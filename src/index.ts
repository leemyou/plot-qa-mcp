#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { execFile, spawn } from "node:child_process";
import { mkdirSync, readdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, basename } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";

// Plot QA — 스토리(Plot Hub)에서 만든 TC를 md로 남기고, 지정한 기기들에서 Maestro로 돌리고, 결과·사진을 TC에 적는다.
// 스토리·기획 읽기는 plot-hub-mcp(get_story·get_doc)로 하고, 이 서버는 3~7단계(TC 저장·실행·결과·이미지)와 도메인 정원 읽기(사전지식)를 맡는다.

const TC_DIR = process.env.PLOT_QA_TC_DIR ?? join(homedir(), "obsidion", "02.Work", "1. DEV", "TEST");
const OUT_ROOT = process.env.PLOT_QA_OUT_DIR ?? join(homedir(), "Desktop", "테스트");
const MAESTRO = process.env.MAESTRO_BIN ?? join(homedir(), ".maestro", "bin", "maestro");
const SLOT = z.enum(["android", "fold", "ios"]).describe("결과를 적을 칸 — android(안드로이드 1 결과)·fold(폴드 결과)·ios(ios 결과)");
type Slot = z.infer<typeof SLOT>;

const out = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });
const run = (f: () => Promise<unknown>) =>
  f().then(out, (e: Error) => ({ isError: true, content: [{ type: "text" as const, text: e.message }] }));
const sh = (cmd: string, args: string[], timeout = 30_000) =>
  promisify(execFile)(cmd, args, { timeout, maxBuffer: 10 * 1024 * 1024 }).then((r) => r.stdout);
const q = (tab: string) => `'${tab.replace(/'/g, "''")}'`;
const stamp = () => new Date(Date.now() + 9 * 3600_000).toISOString().replace(/[-:T]/g, "").slice(0, 12); // KST yyyymmddhhmm

const server = new McpServer({ name: "plot-qa", version: "0.1.0" });

// ── 기기 ────────────────────────────────────────────────────────────────

server.registerTool(
  "qa_devices",
  {
    description: "지금 붙어 있는 테스트 기기 목록 — 안드로이드(adb devices)와 켜져 있는 iOS 시뮬레이터(simctl booted). run_flow·run_parallel의 device에 여기 id를 넣는다",
    inputSchema: {},
  },
  () =>
    run(async () => {
      const android = await sh("adb", ["devices", "-l"]).then(
        (s) => s.split("\n").slice(1).filter((l) => /\bdevice\b/.test(l)).map((l) => ({ id: l.split(/\s+/)[0], info: l.trim() })),
        () => [],
      );
      const ios = await sh("xcrun", ["simctl", "list", "devices", "booted", "-j"]).then(
        (s) =>
          Object.entries(JSON.parse(s).devices as Record<string, { udid: string; name: string }[]>).flatMap(([runtime, ds]) =>
            ds.map((d) => ({ id: d.udid, name: d.name, runtime: runtime.split(".").pop() })),
          ),
        () => [],
      );
      return { android, ios };
    }),
);

// ── TC 문서 (md) ────────────────────────────────────────────────────────
// 지금은 Obsidian 폴더의 md 파일 하나 = TC 한 벌. 나중에 Plot Hub로 옮길 때 이 부분만 바꾼다.
// 표 열은 매칭 TC_250621 양식 + 유저 조건·화면. 결과 칸 표시: PASS / 🟥 실제 결과 / 🟨 확인 필요.
// 담당자·조치여부·조치상세는 수정한 사람이 채우므로 비워 둔다. 사진은 파일 맨 아래 "플로우 사진"에 base64로 넣는다(폴더 따로 안 둠).

const HEAD = ["#", "중요도", "대분류", "중분류", "유저 조건", "화면", "테스트 케이스 행위", "기대 결과 (사용자)", "기대 결과 (어드민)", "안드로이드 1 결과", "폴드(aos) 결과", "ios 결과", "결함상세", "담당자", "조치여부", "조치상세"];
const IDX = { no: 0, userCondition: 4, android: 9, fold: 10, ios: 11, defect: 12 } as const;
const PHOTO = "## 플로우 사진";

const cell = (v: string) => v.replace(/\|/g, "\\|").replace(/\n/g, "<br>");
const uncell = (v: string) => v.trim().replace(/\\\|/g, "|").replace(/<br>/g, "\n");
const rowLine = (cells: string[]) => `| ${cells.map(cell).join(" | ")} |`;
const splitRow = (line: string) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map(uncell);
const mark = (r: string) => (r === "PASS" ? "PASS" : r === "확인 필요" ? "🟨 확인 필요" : `🟥 ${r}`);

function docPath(file: string) {
  return file.includes("/") ? file : join(TC_DIR, file.endsWith(".md") ? file : `${file}.md`);
}
function readTable(file: string) {
  const lines = readFileSync(file, "utf8").split("\n");
  const h = lines.findIndex((l) => l.startsWith("| #"));
  if (h < 0) throw new Error(`TC 표를 못 찾았어요: ${file}`);
  let end = h + 2;
  while (end < lines.length && lines[end].startsWith("|")) end++;
  const rows = lines.slice(h + 2, end).map(splitRow);
  return { lines, start: h + 2, rows };
}

const CASE = z.object({
  importance: z
    .enum(["상", "중", "하"])
    .describe("상 = 다음 행동을 막거나, 데이터가 들어오고 나가는 데 오래 걸려 이탈 가능성이 있을 때. 그 외는 중(값·상태가 맞는지) 또는 하(부가 표시)"),
  big: z.string().describe("대분류 — 예: 인증하기, 어드민, 프로필"),
  mid: z.string().describe("중분류 — 예: 재직/직업, 인증 신청 관리"),
  userCondition: z.string().describe("그 행 시점의 유저 상태. \"유저id (성별, 상태, 루비 N, 매칭권 N, ...)\" 형식. 앞 행에서 값이 바뀌었으면 바뀐 값으로"),
  screen: z.string().describe("확인한 화면. 시트·모달은 얹힌 화면을 '>'로 — 예: \"인증하기 > 재직 인증 신청 시트\", \"고객 상세 > 루비 이력\""),
  action: z
    .string()
    .refine((s) => !s.includes("→"), "한 행에는 한 동작만 — '→'로 이어진 동작은 행을 나눠 주세요")
    .describe("테스트 케이스 행위. 한 행에 한 동작·한 확인 항목만. 한 화면에서 여러 개를 봐도 행을 나눈다. 유저 기본 정보 확인은 케이스로 넣지 않는다(유저 조건 열에)"),
  expectUser: z.string().describe("기대 결과 (사용자 앱). 해당 없으면 \"-\""),
  expectAdmin: z.string().describe("기대 결과 (어드민). 해당 없으면 \"-\""),
  basis: z
    .object({
      kind: z.enum(["spec", "knowledge", "asked"]).describe("spec = 이번 기획서에 적혀 있음, knowledge = 기획서엔 없고 사전지식(정책서·Notion QA 문서·이전 답변)으로 채움, asked = 사용자에게 물어서 정함"),
      source: z.string().min(1).describe("근거 위치 — 기획서 절, 정책 탭(PO_001 등)·Notion 페이지 이름, 또는 '사용자 답변 YYYY-MM-DD'"),
    })
    .describe("기대 결과의 근거. 기획서에도 사전지식에도 없으면 케이스를 만들지 말고 먼저 사용자에게 묻는다"),
});

server.registerTool(
  "tc_create",
  {
    description:
      "스토리 기획으로 만든 TC를 md 파일로 저장한다(지금은 Obsidian TEST 폴더, 나중엔 Plot Hub). TC 만들기 전에 domain_concept로 관련 개념(규칙·주의점·모르는 것)을 읽고, gaps(모르는 것)에 걸리는 기대값은 사전지식으로 메우지 말고 사용자에게 묻는다. 부르기 전에 기획서의 빈 곳(기대값·예외·수치가 없는 곳)을 찾아 사전지식(시트 PO_001~006 정책 탭, Notion QA 문서: 플레이북·루비 규칙·앱↔어드민 대응표·교훈 기록)으로 채우고, 거기에도 없으면 사용자에게 물어 답을 받은 뒤 부른다. 각 케이스의 basis에 근거를 남긴다. 결과의 rows로 케이스 번호(#)를 알려 준다",
    inputSchema: {
      storyKey: z.string().describe("예: S-7 또는 T-113 — 파일 이름에 쓴다"),
      title: z.string().describe("문서 제목 — 예: 재직 간편인증 E2E"),
      device: z.string().describe("테스트 기기 — 예: 안드로이드 / 아이폰"),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("기준 일자 YYYY-MM-DD"),
      storyUrl: z.string().optional().describe("스토리·기획서 링크"),
      cases: z.array(CASE).min(1),
    },
  },
  ({ storyKey, title, device, date, storyUrl, cases }) =>
    run(async () => {
      mkdirSync(TC_DIR, { recursive: true });
      let file = join(TC_DIR, `${date}_${storyKey}_${title.replace(/[\\/:*?"<>|]/g, "")}.md`);
      for (let i = 2; existsSync(file); i++) file = file.replace(/( \(\d+\))?\.md$/, ` (${i}).md`);
      const outside = cases.flatMap((c, i) => (c.basis.kind === "spec" ? [] : [`- #${i + 1} ${c.action} — ${c.basis.kind === "asked" ? "질문해서 정함" : "사전지식"}: ${c.basis.source}`]));
      const md = [
        "---",
        `story: ${storyKey}`,
        `date: ${date}`,
        `device: ${device}`,
        "tags: [tc, e2e]",
        "---",
        `# ${storyKey} ${title}`,
        "",
        "| 테스트 기기 | 기준 일자 | 스토리 |",
        "| --- | --- | --- |",
        rowLine([device, date, storyUrl ?? storyKey]),
        "",
        "## TC",
        "",
        rowLine(HEAD),
        `|${HEAD.map(() => " --- ").join("|")}|`,
        ...cases.map((c, i) => rowLine([String(i + 1), c.importance, c.big, c.mid, c.userCondition, c.screen, c.action, c.expectUser, c.expectAdmin, "", "", "", "", "", "", ""])),
        "",
        "결과 표시: PASS · 🟥 기대와 다른 실제 결과 · 🟨 확인 필요(기대값이 정해지지 않음)",
        "",
        "## 기획서 밖에서 채운 기대값",
        "",
        ...(outside.length ? outside : ["- 없음"]),
        "",
        PHOTO,
        "",
      ].join("\n");
      writeFileSync(file, md);
      return { file, rows: cases.map((c, i) => ({ no: i + 1, action: c.action, basis: c.basis })) };
    }),
);

server.registerTool(
  "tc_read",
  {
    description: "TC md 파일의 케이스를 번호(#)와 함께 읽는다. 실행 전에 무엇을 돌릴지, 기록할 때 몇 번인지 확인할 때 쓴다",
    inputSchema: { file: z.string().describe("tc_create가 준 파일 경로 또는 TEST 폴더 안 파일 이름") },
  },
  ({ file }) =>
    run(async () => {
      const { rows } = readTable(docPath(file));
      return rows.map((r) => Object.fromEntries(HEAD.map((h, i) => [h, r[i] ?? ""])));
    }),
);

server.registerTool(
  "tc_record",
  {
    description:
      "실행 결과를 TC에 적는다. 기대와 같으면 result=\"PASS\", 다르면 '확인 필요'나 FAIL이 아니라 실제로 나온 결과를 그대로 적는다(🟥). '확인 필요'는 기대값 자체가 정해지지 않았을 때만(🟨). defect에는 결함만 짧게 — 참고 메모·원인 추정은 적지 않는다. 담당자·조치여부·조치상세는 건드리지 않는다",
    inputSchema: {
      file: z.string(),
      results: z
        .array(
          z.object({
            no: z.number().int().min(1).describe("케이스 번호(#)"),
            slot: SLOT,
            result: z.string().min(1).describe("\"PASS\" · \"확인 필요\" · 또는 실제 결과 문장"),
            defect: z.string().optional().describe("결함상세 — 결함일 때만"),
            userCondition: z.string().optional().describe("실행 중 바뀐 유저 상태를 반영할 때만"),
          }),
        )
        .min(1),
    },
  },
  ({ file, results }) =>
    run(async () => {
      const path = docPath(file);
      const { lines, start, rows } = readTable(path);
      for (const r of results) {
        const row = rows.find((x) => x[IDX.no] === String(r.no));
        if (!row) throw new Error(`#${r.no} 케이스가 없어요`);
        while (row.length < HEAD.length) row.push("");
        row[IDX[r.slot as Slot]] = mark(r.result);
        if (r.defect) row[IDX.defect] = r.defect;
        if (r.userCondition) row[IDX.userCondition] = r.userCondition;
      }
      lines.splice(start, rows.length, ...rows.map(rowLine));
      writeFileSync(path, lines.join("\n"));
      const n = (f: (x: string) => boolean) => results.filter((r) => f(r.result)).length;
      return { file: path, pass: n((x) => x === "PASS"), different: n((x) => x !== "PASS" && x !== "확인 필요"), check: n((x) => x === "확인 필요") };
    }),
);

server.registerTool(
  "tc_attach_images",
  {
    description:
      "TC md 맨 아래 '플로우 사진' 섹션에 사진을 플로우별로 이어 붙인다. 사진은 줄여서 base64로 파일 안에 넣는다(따로 폴더를 두지 않음). flow_image로 만든 전체 플로우 사진과 케이스별 앱·어드민 스크린샷을 같이 넣을 수 있다",
    inputSchema: {
      file: z.string(),
      flows: z
        .array(
          z.object({
            heading: z.string().describe("예: \"#7~#8 카카오 제출 → 신청 접수\""),
            note: z.string().optional(),
            images: z.array(z.object({ path: z.string(), caption: z.string() })).min(1),
          }),
        )
        .min(1),
      width: z.number().int().default(360).describe("본문에 넣을 사진 너비(px). 전체 플로우 사진은 자동으로 넓게"),
    },
  },
  ({ file, flows, width }) =>
    run(async () => {
      const path = docPath(file);
      const parts: string[] = [];
      for (const f of flows) {
        parts.push(`### ${f.heading}`, "", ...(f.note ? [f.note, ""] : []));
        for (const img of f.images) {
          const meta = await sharp(img.path).metadata();
          const w = (meta.width ?? width) > (meta.height ?? 0) ? Math.min(meta.width ?? 1600, 1600) : width;
          const buf = await sharp(img.path).resize({ width: w, withoutEnlargement: true }).jpeg({ quality: 72 }).toBuffer();
          parts.push(`![${img.caption}](data:image/jpeg;base64,${buf.toString("base64")})`, `*${img.caption}*`, "");
        }
      }
      let md = readFileSync(path, "utf8");
      if (!md.includes(PHOTO)) md += `\n${PHOTO}\n`;
      writeFileSync(path, md.trimEnd() + "\n\n" + parts.join("\n") + "\n");
      return { file: path, flows: flows.length, images: flows.reduce((n, f) => n + f.images.length, 0) };
    }),
);

// ── 실행 ────────────────────────────────────────────────────────────────

type RunResult = { device: string; slot?: Slot; ok: boolean; dir: string; screenshots: string[]; log: string };

function maestro(device: string, flowFile: string, dir: string, timeoutMs: number): Promise<RunResult> {
  return new Promise((resolve) => {
    // takeScreenshot 결과가 dir에 떨어지도록 cwd를 실행 폴더로
    const p = spawn(MAESTRO, ["--device", device, "test", flowFile, "--debug-output", join(dir, "debug")], { cwd: dir });
    let log = "";
    p.stdout.on("data", (d) => (log += d));
    p.stderr.on("data", (d) => (log += d));
    const t = setTimeout(() => p.kill("SIGTERM"), timeoutMs);
    const done = (ok: boolean) => {
      clearTimeout(t);
      const screenshots = readdirSync(dir).filter((f) => /\.(png|jpe?g)$/i.test(f)).sort().map((f) => join(dir, f));
      resolve({ device, ok, dir, screenshots, log: log.slice(-4000) });
    };
    p.on("close", (code) => done(code === 0));
    p.on("error", (e) => ((log += String(e)), done(false)));
  });
}

function prepare(runName: string, device: string, flowYaml?: string, flowPath?: string) {
  if (!flowYaml && !flowPath) throw new Error("flowYaml이나 flowPath 중 하나는 있어야 해요");
  const dir = join(OUT_ROOT, `${stamp()}-${runName}`, device.slice(0, 12));
  mkdirSync(dir, { recursive: true });
  const flowFile = flowPath ?? join(dir, "flow.yaml");
  if (flowYaml) writeFileSync(flowFile, flowYaml);
  if (!existsSync(flowFile)) throw new Error(`flow 파일이 없어요: ${flowFile}`);
  return { dir, flowFile };
}

const FLOW = {
  flowYaml: z.string().optional().describe("Maestro flow YAML 본문. 각 확인 지점마다 takeScreenshot: <행번호>-<설명> 을 넣으면 사진이 TC 행과 짝지어진다"),
  flowPath: z.string().optional().describe("이미 있는 flow 파일 경로(앱 저장소의 .maestro/…)"),
  runName: z.string().describe("폴더 이름에 붙을 요약 — 예: S-7-재직간편인증"),
  timeoutSec: z.number().int().positive().default(600),
};

server.registerTool(
  "run_flow",
  {
    description: "기기 한 대에서 Maestro flow를 돌린다. 결과·스크린샷은 ~/Desktop/테스트/<시각>-<runName>/<기기>/ 에 남는다. dev 앱에서만 돌린다",
    inputSchema: { device: z.string().describe("qa_devices의 id"), ...FLOW },
  },
  ({ device, flowYaml, flowPath, runName, timeoutSec }) =>
    run(async () => {
      const { dir, flowFile } = prepare(runName, device, flowYaml, flowPath);
      return maestro(device, flowFile, dir, timeoutSec * 1000);
    }),
);

server.registerTool(
  "run_parallel",
  {
    description:
      "같은 flow를 여러 기기에서 동시에 돌린다. 각 기기에 결과 칸(slot)을 정해 주면 결과에 slot이 같이 나와 tc_record에 바로 쓸 수 있다. 같은 기기를 다른 MCP(시뮬레이터 도구 등)가 동시에 쓰지 않게 한다",
    inputSchema: {
      devices: z.array(z.object({ device: z.string(), slot: SLOT })).min(1),
      ...FLOW,
    },
  },
  ({ devices, flowYaml, flowPath, runName, timeoutSec }) =>
    run(async () =>
      Promise.all(
        devices.map(async ({ device, slot }) => {
          const { dir, flowFile } = prepare(runName, device, flowYaml, flowPath);
          return { ...(await maestro(device, flowFile, dir, timeoutSec * 1000)), slot };
        }),
      ),
    ),
);

// ── 플로우 이미지 ───────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

server.registerTool(
  "flow_image",
  {
    description:
      "스크린샷들을 화살표로 이어 한 장의 플로우 이미지로 만든다(새로 그리지 않고 있는 사진을 배치). 앱·어드민 사진을 섞어도 된다. 만든 파일은 tc_attach_images로 TC md 맨 아래에 붙인다",
    inputSchema: {
      title: z.string(),
      images: z.array(z.object({ path: z.string(), caption: z.string() })).min(1),
      out: z.string().optional().describe("저장 경로. 없으면 첫 사진 폴더의 flow-all.png"),
      height: z.number().int().default(480),
    },
  },
  ({ title, images, out: outPath, height }) =>
    run(async () => {
      const PAD = 24, GAP = 60, TITLE_H = 64, CAP_H = 44;
      const tiles = await Promise.all(images.map((i) => sharp(i.path).resize({ height }).png().toBuffer({ resolveWithObject: true })));
      const width = PAD * 2 + tiles.reduce((s, t) => s + t.info.width, 0) + GAP * (tiles.length - 1);
      const H = TITLE_H + PAD + height + CAP_H + PAD;
      let x = PAD;
      const layers: sharp.OverlayOptions[] = [];
      let svg = `<rect width="${width}" height="${TITLE_H}" fill="#eeeeee"/><text x="${PAD}" y="${TITLE_H / 2 + 10}" font-size="28" font-family="Apple SD Gothic Neo, Noto Sans CJK KR, sans-serif">${esc(title)}</text>`;
      tiles.forEach((t, i) => {
        layers.push({ input: t.data, left: x, top: TITLE_H + PAD });
        svg += `<rect x="${x - 0.5}" y="${TITLE_H + PAD - 0.5}" width="${t.info.width + 1}" height="${height + 1}" fill="none" stroke="#ccc"/>`;
        svg += `<text x="${x + t.info.width / 2}" y="${TITLE_H + PAD + height + 30}" font-size="18" text-anchor="middle" font-family="Apple SD Gothic Neo, Noto Sans CJK KR, sans-serif">${esc(images[i].caption)}</text>`;
        x += t.info.width;
        if (i < tiles.length - 1) {
          const ay = TITLE_H + PAD + height / 2;
          svg += `<line x1="${x + 12}" y1="${ay}" x2="${x + GAP - 22}" y2="${ay}" stroke="#444" stroke-width="5"/><polygon points="${x + GAP - 12},${ay} ${x + GAP - 26},${ay - 11} ${x + GAP - 26},${ay + 11}" fill="#444"/>`;
          x += GAP;
        }
      });
      const file = outPath ?? join(images[0].path, "..", "flow-all.png");
      await sharp({ create: { width, height: H, channels: 3, background: "#ffffff" } })
        .composite([{ input: Buffer.from(`<svg width="${width}" height="${H}" xmlns="http://www.w3.org/2000/svg">${svg}</svg>`), top: 0, left: 0 }, ...layers])
        .png()
        .toFile(file);
      return { file, name: basename(file), width, height: H };
    }),
);

// ── 도메인 정원 (Plot Hub 개념 지도) ────────────────────────────────────
// plot-hub-mcp의 plot_api는 8만 자에서 잘라서 35개 개념 중 앞 10개만 읽힌다(응답 대부분이 서명된 스크린샷 URL).
// 여기서 같은 허브 API(GET /work/domain-graph)를 직접 불러 URL을 빼고 개념 단위로 잘라 준다. 읽기(GET)만 한다.

const HUB_URL = (process.env.PLOT_HUB_URL ?? "https://rokx0h2bkf.execute-api.ap-northeast-2.amazonaws.com").replace(/\/$/, "");

type GNode = {
  id: string; name: string; type?: string; place?: string; summary?: string;
  rules?: string[]; pitfalls?: string[]; gaps?: string[];
  decisions?: { date?: string; src?: string; text: string }[];
  code?: { file: string; text: string }[];
  sources?: string[]; screens?: string[]; shots?: { id: string; title?: string; url?: string }[];
  openBugs?: unknown[]; recent?: number;
};
type GEdge = { from: string; to: string; rel: string; src?: string[] };
type GLog = { at: string; materials?: number; nodes: string[]; text: string };
type Graph = { nodes: GNode[]; edges: GEdge[]; log: GLog[]; grownAt?: string };

// 회원 여정 1~5 → 결제 → 운영 순. 모르는 place 값은 맨 뒤
const PLACE_ORDER = ["signup", "intro", "like", "match", "leave", "pay", "ops"];
const placeRank = (p?: string) => {
  const i = PLACE_ORDER.indexOf(p ?? "");
  return i < 0 ? PLACE_ORDER.length : i;
};

// 서명 URL(X-Amz-)·url 키는 어디서든 뺀다
function scrub<T>(v: T): T {
  if (typeof v === "string") return (v.includes("X-Amz-") ? "(서명 URL 제거)" : v) as T;
  if (Array.isArray(v)) return v.map(scrub) as T;
  if (v && typeof v === "object")
    return Object.fromEntries(Object.entries(v).filter(([k]) => k !== "url").map(([k, x]) => [k, scrub(x)])) as T;
  return v;
}

let graphCache: { at: number; graph: Graph } | undefined;
async function domainGraph(): Promise<Graph> {
  if (graphCache && Date.now() - graphCache.at < 10 * 60_000) return graphCache.graph;
  const token = process.env.PLOT_HUB_TOKEN;
  if (!token) throw new Error("PLOT_HUB_TOKEN이 없어요 — plot-hub MCP와 같은 토큰을 이 서버 환경변수로 넣어 주세요");
  const res = await fetch(`${HUB_URL}/mcp/api`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ method: "GET", path: "/work/domain-graph" }),
  });
  const text = await res.text();
  let data: { graph?: Graph; error?: string };
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`허브 응답을 읽지 못했어요 (${res.status}): ${text.slice(0, 200)}`);
  }
  if (!res.ok || !data.graph) throw new Error(data.error ?? `허브 요청 실패 (${res.status})`);
  const graph = scrub({ nodes: data.graph.nodes ?? [], edges: data.graph.edges ?? [], log: data.graph.log ?? [], grownAt: data.graph.grownAt });
  graphCache = { at: Date.now(), graph };
  return graph;
}

server.registerTool(
  "domain_concepts",
  {
    description:
      "Plot Hub '도메인 정원'의 서비스 개념 목록(35개 안팎)을 짧게 준다 — id·이름·type(concept 개념/feature 기능·상품/metric 지표/screen 화면)·place(여정 구간: signup 1 가입·심사, intro 2 소개, like 3 호감 표시, match 4 매칭, leave 5 휴면·탈퇴, pay 결제, ops 운영)·recent(최근 7일 새 재료)·openBugs(열린 결함 수)·gaps(모르는 것 개수). 회원 여정 순으로 정렬. 자세한 건 domain_concept로 읽는다",
    inputSchema: { place: z.string().optional().describe("이 구간만 — 예: signup, pay") },
  },
  ({ place }) =>
    run(async () => {
      const g = await domainGraph();
      const nodes = g.nodes
        .filter((n) => !place || n.place === place)
        .sort((a, b) => placeRank(a.place) - placeRank(b.place));
      return {
        grownAt: g.grownAt,
        total: nodes.length,
        gapsTotal: nodes.reduce((s, n) => s + (n.gaps?.length ?? 0), 0),
        places: [...new Set(g.nodes.map((n) => n.place))].sort((a, b) => placeRank(a) - placeRank(b)),
        concepts: nodes.map((n) => ({
          id: n.id, name: n.name, type: n.type, place: n.place,
          recent: n.recent ?? 0, openBugs: n.openBugs?.length ?? 0, gaps: n.gaps?.length ?? 0,
        })),
      };
    }),
);

server.registerTool(
  "domain_concept",
  {
    description:
      "도메인 정원 개념 하나를 자세히 읽는다 — summary·rules(규칙)·pitfalls(주의점)·decisions(결정)·gaps(모르는 것 원문)·code(코드 근거)·sources·화면 이름, 연결된 개념과 관계, 관련 학습 로그. TC를 만들기 전에 관련 개념을 이걸로 읽는다. gaps에 걸리는 기대값은 사전지식으로 메우지 말고 사용자에게 묻는다",
    inputSchema: { query: z.string().min(1).describe("개념 id(예: ruby) 또는 이름 일부(예: 루비, 회원 인증)") },
  },
  ({ query }) =>
    run(async () => {
      const g = await domainGraph();
      const ql = query.trim().toLowerCase();
      const exact = g.nodes.filter((n) => n.id === ql || n.name.toLowerCase() === ql);
      const hits = exact.length ? exact : g.nodes.filter((n) => n.id.includes(ql) || n.name.toLowerCase().includes(ql));
      if (!hits.length) return { error: `'${query}'에 맞는 개념이 없어요`, concepts: g.nodes.map((n) => `${n.id} ${n.name}`) };
      if (hits.length > 1) return { error: "여러 개념이 맞아요 — id로 다시 불러 주세요", candidates: hits.map((n) => ({ id: n.id, name: n.name })) };
      const n = hits[0];
      const name = (id: string) => g.nodes.find((x) => x.id === id)?.name ?? id;
      const titles = new Map((n.shots ?? []).map((s) => [s.id, s.title]));
      return {
        id: n.id, name: n.name, type: n.type, place: n.place, summary: n.summary,
        recent: n.recent ?? 0, openBugs: n.openBugs ?? [],
        gaps: n.gaps ?? [], rules: n.rules ?? [], pitfalls: n.pitfalls ?? [], decisions: n.decisions ?? [],
        code: n.code ?? [], sources: n.sources ?? [],
        screens: (n.screens ?? []).map((id) => ({ id, title: titles.get(id) })),
        shots: n.shots?.length ?? 0,
        relations: g.edges
          .filter((e) => e.from === n.id || e.to === n.id)
          .map((e) => (e.from === n.id
            ? { dir: "→", other: e.to, otherName: name(e.to), rel: e.rel, src: e.src }
            : { dir: "←", other: e.from, otherName: name(e.from), rel: e.rel, src: e.src })),
        log: g.log.filter((l) => l.nodes.includes(n.id)).map((l) => ({ at: l.at, text: l.text })),
      };
    }),
);

await server.connect(new StdioServerTransport());
