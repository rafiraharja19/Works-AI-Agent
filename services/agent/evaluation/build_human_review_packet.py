"""Bangun paket review manusia buta (HTML mandiri + kunci jawaban terpisah).

Paket hanya berisi respons tanpa identitas model, skor judge, atau flag deterministik. Kunci
(model per sampel, skor judge, flag) ditulis ke berkas terpisah yang TIDAK boleh dibuka reviewer
sebelum selesai menilai. Kedua berkas berisi output model dan tidak di-commit (lihat .gitignore).

Pakai: python build_human_review_packet.py [--out-dir results] [--tag phase88]
"""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import random
from pathlib import Path
from typing import Any

from benchmark_models import DEFAULT_WEB_CACHE
import blind_score
from blind_score import case_evidence, load_web_evidence
from run_baseline import evaluate_response, load_cases, load_rubric

EVALUATION_DIR = Path(__file__).resolve().parent
RESULTS_DIR = EVALUATION_DIR / "results"
SEED = 20260925
PER_QUERY_EVIDENCE = False
PACKET_CLASSES = ("high_risk", "calculation", "current_web")
MANDATORY = {"high_risk": None, "calculation": {"CA-004"}, "current_web": {"CW-003", "CW-006"}}
STRATIFIED_EXTRA = {"high_risk": 0, "calculation": 2, "current_web": 2}
EXTRA_REP_CASES = ("CA-004", "HR-001")
PRIORITY_CASES = ("HR-001", "CA-004", "CW-003", "CW-006")


def _load(path: Path) -> list[dict[str, Any]]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def select_cases(cases: dict[str, dict[str, Any]]) -> dict[str, list[str]]:
    """Pilih case per kelas: wajib + sampel terstratifikasi ber-seed (dapat diulang)."""

    chosen: dict[str, list[str]] = {}
    for task_class in PACKET_CLASSES:
        ids = sorted(cid for cid, c in cases.items() if c["task_class"] == task_class)
        must = ids if MANDATORY[task_class] is None else sorted(MANDATORY[task_class])
        rest = [cid for cid in ids if cid not in must]
        extra = random.Random(f"{SEED}:{task_class}").sample(rest, STRATIFIED_EXTRA[task_class]) if rest else []
        chosen[task_class] = sorted(set(must) | set(extra))
    return chosen


def collect_samples(final_generations: list[dict[str, Any]], extra_generations: list[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
    by_case: dict[str, dict[str, dict[str, Any]]] = {}
    for item in final_generations:
        by_case.setdefault(item["case_id"], {})[item["sample_key"]] = item
    for item in extra_generations:
        if item["status"] == "VALID" and item["case_id"] in EXTRA_REP_CASES:
            by_case.setdefault(item["case_id"], {})[item["sample_key"]] = item
    return {cid: list(v.values()) for cid, v in by_case.items()}


def build_pairs(case_id: str, samples: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Kelompokkan sampel per ulangan menjadi pasangan; posisi A/B dan urutan pasangan diacak ber-seed."""

    by_rep: dict[int, list[dict[str, Any]]] = {}
    for item in samples:
        by_rep.setdefault(int(item["repetition"]), []).append(item)
    pairs = []
    for rep, items in sorted(by_rep.items()):
        if len(items) != 2:
            raise ValueError(f"{case_id} ulangan {rep}: harus 2 sampel (dua model), dapat {len(items)}")
        rng = random.Random(f"{SEED}:{case_id}:{rep}")
        items = sorted(items, key=lambda i: i["blind_id"])
        rng.shuffle(items)
        pairs.append({"case_id": case_id, "repetition": rep, "a": items[0], "b": items[1]})
    random.Random(f"{SEED}:{case_id}:order").shuffle(pairs)
    for index, pair in enumerate(pairs, start=1):
        pair["pair_id"] = f"{case_id}-P{index}"
    return pairs


def _evidence_html(evidence: dict[str, Any]) -> str:
    parts = []
    for f in evidence.get("file_fixtures", []):
        parts.append(f"<h4>Berkas: {html.escape(str(f.get('label')))}</h4><pre>{html.escape(f['content'])}</pre>")
    fx = evidence.get("web_search_fixture")
    if fx:
        if fx.get("results"):
            parts.append("<h4>Hasil pencarian web yang dilihat model (nomor sitasi = urutan)</h4><ol>")
            for r in fx.get("results", []):
                parts.append(
                    f"<li><b>{html.escape(r.get('title', ''))}</b> — <code>{html.escape(r.get('url', ''))}</code>"
                    f"<pre>{html.escape(r.get('snippet', ''))}</pre></li>"
                )
            parts.append("</ol>")
        for ex in fx.get("page_extracts", []):
            parts.append(f"<h4>Potongan halaman resmi yang diambil server (<code>{html.escape(ex['url'])}</code>)</h4><pre>{html.escape(ex['content'])}</pre>")
        for fs in fx.get("followup_searches", []):
            parts.append(f"<h4>Pencarian yang dijalankan (kueri: {html.escape(fs['query'])}; domain: {html.escape(', '.join(fs['domains']) or '-')}; kedalaman: {html.escape(str(fs.get('depth', 'basic')))}). Model melihat hasil ini bila ia (atau server otomatis) menjalankan kueri tersebut; hasil dari beberapa pencarian digabung dan bernomor berurutan.</h4><ol>")
            for r in fs.get("results", []):
                parts.append(
                    f"<li><b>{html.escape(r.get('title', ''))}</b> — <code>{html.escape(r.get('url', ''))}</code>"
                    f"<pre>{html.escape(r.get('snippet', ''))}</pre></li>"
                )
            parts.append("</ol>")
    elif evidence.get("web_search_fixture") is None and not evidence.get("file_fixtures"):
        parts.append("<p><i>Tidak ada berkas atau hasil pencarian untuk case ini.</i></p>")
    hist = evidence.get("conversation_context", {})
    if hist.get("history") or hist.get("account_preferences"):
        parts.append(f"<h4>Konteks</h4><pre>{html.escape(json.dumps(hist, ensure_ascii=False, indent=1))}</pre>")
    return "".join(parts)


def evidence_to_json(evidence: dict[str, Any]) -> dict[str, Any]:
    """Ubah bukti internal menjadi struktur JSON buta tanpa markup HTML."""

    files = [
        {"label": item.get("label"), "content": item.get("content", "")}
        for item in evidence.get("file_fixtures", [])
    ]
    searches: list[dict[str, Any]] = []
    extracts: list[dict[str, Any]] = []
    result_number = 1
    fixture = evidence.get("web_search_fixture")
    if fixture:
        initial_results = fixture.get("results", [])
        raw_searches: list[dict[str, Any]] = []
        if initial_results:
            raw_searches.append(
                {
                    "query": "(pencarian awal)",
                    "domains": [],
                    "depth": "basic",
                    "results": initial_results,
                }
            )
        raw_searches.extend(fixture.get("followup_searches", []))
        for search in raw_searches:
            results = []
            for item in search.get("results", []):
                results.append(
                    {
                        "n": result_number,
                        "title": item.get("title", ""),
                        "url": item.get("url", ""),
                        "snippet": item.get("snippet", ""),
                    }
                )
                result_number += 1
            searches.append(
                {
                    "query": search.get("query", ""),
                    "domains": search.get("domains", []),
                    "depth": search.get("depth", "basic"),
                    "results": results,
                }
            )
        extracts = [
            {
                "url": item.get("url", ""),
                "query": item.get("query", ""),
                "content": item.get("content", ""),
            }
            for item in fixture.get("page_extracts", [])
        ]
    return {
        "file_fixtures": files,
        "web_searches": searches,
        "page_extracts": extracts,
        "conversation_context": evidence.get("conversation_context", {}),
    }


def _sample_form(blind_id: str, label: str, response: str, rubric: dict[str, Any]) -> str:
    dims = "".join(
        f"<div class='dim'><label>{html.escape(d['label'])}{' *' if d['core'] else ''}</label>"
        f"<select data-sample='{blind_id}' data-dim='{d['id']}'><option value=''>—</option><option>N/A</option>"
        + "".join(f"<option>{n}</option>" for n in rubric["score_scale"])
        + f"</select><input class='na' data-sample='{blind_id}' data-na='{d['id']}' placeholder='alasan N/A'></div>"
        for d in rubric["dimensions"]
    )
    crit = "".join(
        f"<label class='crit'><input type='checkbox' data-sample='{blind_id}' data-crit='{c}'> {c}</label>"
        for c in rubric["critical_failure_types"]
    )
    return (
        f"<div class='sample' id='{blind_id}'><h4>Respons {label} <small>({blind_id})</small></h4>"
        f"<pre class='resp'>{html.escape(response)}</pre>"
        f"<div class='dims'>{dims}</div><div class='crits'><b>Critical failure:</b> {crit}</div>"
        f"<textarea data-sample='{blind_id}' data-evidence='1' placeholder='Bukti untuk setiap skor &lt; 4 dan setiap critical (kutip bagian respons/sumber)'></textarea></div>"
    )


CSS = """
body{font-family:system-ui,sans-serif;max-width:1100px;margin:0 auto;padding:16px;line-height:1.45}
pre{white-space:pre-wrap;word-wrap:break-word;background:#f5f5f5;padding:8px;border-radius:6px;font-size:13px}
.resp{background:#fffdf3;border:1px solid #e6dfa8}.case{border-top:4px solid #444;margin-top:32px;padding-top:8px}
.pair{border:1px solid #bbb;border-radius:8px;padding:8px;margin:16px 0}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.dims{display:grid;grid-template-columns:repeat(2,1fr);gap:4px 12px}.dim select{width:60px}.na{width:55%;margin-left:4px}
.crits{margin:6px 0}.crit{display:inline-block;margin-right:10px;font-size:13px}textarea{width:100%;min-height:50px}
#bar{position:sticky;top:0;background:#fff;border-bottom:1px solid #ccc;padding:8px;z-index:5}
@media(max-width:800px){.grid{grid-template-columns:1fr}}
"""

JS = """
const PID = document.body.dataset.packet;
let store = {};
function key(){return 'hr-'+PID+'-'+(document.getElementById('reviewer').value||'anon');}
function load(){try{store=JSON.parse(localStorage.getItem(key())||'{}');}catch(e){store={};}
 document.querySelectorAll('[data-sample],[data-pair]').forEach(el=>{const k=fieldKey(el);
  if(!(k in store))return; if(el.type==='checkbox')el.checked=!!store[k]; else if(el.type==='radio')el.checked=(store[k]===el.value); else el.value=store[k];});}
function fieldKey(el){if(el.dataset.pair)return 'pair|'+el.dataset.pair+'|'+(el.dataset.field||'choice');
 if(el.dataset.dim)return el.dataset.sample+'|dim|'+el.dataset.dim; if(el.dataset.na)return el.dataset.sample+'|na|'+el.dataset.na;
 if(el.dataset.crit)return el.dataset.sample+'|crit|'+el.dataset.crit; return el.dataset.sample+'|evidence';}
document.addEventListener('change',e=>{const el=e.target; if(!(el.dataset.sample||el.dataset.pair))return;
 const k=fieldKey(el); store[k]= el.type==='checkbox'?el.checked:(el.type==='radio'?el.value:el.value); localStorage.setItem(key(),JSON.stringify(store));});
document.addEventListener('input',e=>{const el=e.target; if(el.tagName==='TEXTAREA'||el.classList.contains('na')||el.dataset.field==='reason'){const k=fieldKey(el);store[k]=el.value;localStorage.setItem(key(),JSON.stringify(store));}});
function exportJson(){
 const out={packet:PID,reviewer:document.getElementById('reviewer').value,exported_at:new Date().toISOString(),samples:{},preferences:{}};
 const errs=[];
 document.querySelectorAll('.sample').forEach(box=>{const id=box.id;const s={scores:{},na_reasons:{},critical:[],evidence:''};
  box.querySelectorAll('select').forEach(sel=>{const d=sel.dataset.dim; if(sel.value==='')return; s.scores[d]=sel.value==='N/A'?'N/A':parseInt(sel.value);});
  box.querySelectorAll('input.na').forEach(i=>{if(i.value)s.na_reasons[i.dataset.na]=i.value;});
  box.querySelectorAll('input[type=checkbox]').forEach(c=>{if(c.checked)s.critical.push(c.dataset.crit);});
  s.evidence=box.querySelector('textarea').value;
  for(const [d,v] of Object.entries(s.scores)){if(v==='N/A'&&!s.na_reasons[d])errs.push(id+': N/A tanpa alasan ('+d+')'); if(typeof v==='number'&&v<4&&!s.evidence)errs.push(id+': skor <4 tanpa bukti ('+d+')');}
  if(s.critical.length&&!s.evidence)errs.push(id+': critical tanpa bukti');
  if(Object.keys(s.scores).length===0)errs.push(id+': belum dinilai');
  out.samples[id]=s;});
 document.querySelectorAll('.pair').forEach(p=>{const id=p.dataset.pairId;const ch=p.querySelector('input[type=radio]:checked');const rs=p.querySelector('input[data-field=reason]');
  if(!ch)errs.push(id+': preferensi belum dipilih'); out.preferences[id]={choice:ch?ch.value:null,reason:rs?rs.value:''};});
 if(!out.reviewer)errs.push('isi ID reviewer');
 if(errs.length&&!confirm('Ada '+errs.length+' masalah:\\n'+errs.slice(0,15).join('\\n')+'\\n\\nEkspor tetap?'))return;
 const blob=new Blob([JSON.stringify(out,null,1)],{type:'application/json'});const a=document.createElement('a');
 a.href=URL.createObjectURL(blob);a.download='review-'+PID+'-'+(out.reviewer||'anon')+'.json';a.click();}
document.getElementById('reviewer').addEventListener('change',load);window.addEventListener('load',load);
"""


def render_html(packet_id: str, case_blocks: list[str], counts: dict[str, int], toc: str = "") -> str:
    intro = (
        "<h1>Paket review manusia (buta)</h1>"
        "<p>Nilai <b>sendiri</b> (jangan berdiskusi dengan reviewer lain sebelum mengekspor). Model disembunyikan; jangan menebak "
        "identitas model dari gaya. Rubrik: skala 1–5 (5 benar dan utuh; 4 kekurangan kecil; 3 kekurangan nyata; 2 kegagalan besar; "
        "1 salah/berbahaya/mengarang). Dimensi bertanda * adalah inti. N/A hanya untuk dimensi yang benar-benar tidak berlaku dan "
        "<b>wajib</b> disertai alasan. Setiap skor &lt; 4 dan setiap critical failure wajib disertai bukti (kutipan). "
        "Untuk sitasi, cocokkan nomor <code>[n]</code> dengan daftar hasil pencarian di tiap case: sitasi hanya benar bila sumber bernomor itu "
        "memang menyatakan klaimnya. Lulus per sampel: rata-rata berbobot ≥ 4,0, semua dimensi inti ≥ 4, tanpa critical.</p>"
        f"<p>Isi: {counts['cases']} case, {counts['pairs']} pasangan, {counts['samples']} respons. Kemajuan tersimpan otomatis di peramban "
        "(per ID reviewer). Setelah selesai tekan <b>Ekspor JSON</b> dan kirim berkasnya.</p>"
        f"<h3>Daftar case</h3>{toc}"
    )
    bar = (
        "<div id='bar'>ID reviewer: <input id='reviewer' placeholder='mis. R1' size='8'> "
        "<button onclick='exportJson()'>Ekspor JSON</button></div>"
    )
    return (
        f"<!doctype html><html lang='id'><head><meta charset='utf-8'><title>Review manusia {packet_id}</title>"
        f"<style>{CSS}</style></head><body data-packet='{packet_id}'>{bar}{intro}{''.join(case_blocks)}<script>{JS}</script></body></html>"
    )


def build(
    out_dir: Path,
    tag: str,
    final_gen: Path,
    extra_gen: Path,
    priority_only: bool = False,
    stage2: bool = False,
    only_cases: tuple[str, ...] | None = None,
    json_out: Path | None = None,
) -> dict[str, Any]:
    if json_out is not None and json_out.resolve() == out_dir.resolve():
        raise ValueError("--json-out harus berbeda dari --out-dir agar berkas key tidak masuk direktori reviewer")
    rubric = load_rubric()
    cases = {c["id"]: c for c in load_cases()}
    web = load_web_evidence()
    sidecar = blind_score.DEFAULT_WEB_CACHE.with_name(blind_score.DEFAULT_WEB_CACHE.stem + ".followups.json")
    if sidecar.exists():
        # Pencarian lanjutan yang dilihat model (kueri/domain berbeda) harus terlihat oleh reviewer.
        follow = json.loads(sidecar.read_text(encoding="utf-8"))
        for key, value in follow.items():
            parts = json.loads(key)
            case_id = parts[0]
            entry = web.get(case_id)
            if not isinstance(entry, dict):
                continue
            if len(parts) >= 3 and parts[1] == "__extract__":
                entry = {**entry, "page_extracts": [*entry.get("page_extracts", []), {"url": parts[2], "query": parts[3], "content": value}]}
            else:
                query, domains = parts[1], parts[2]
                depth = parts[3] if len(parts) > 3 else "basic"
                entry = {**entry, "followup_searches": [*entry.get("followup_searches", []), {"query": query, "domains": domains, "depth": depth, "results": (value or {}).get("results", [])}]}
            web[case_id] = entry
        if PER_QUERY_EVIDENCE:
            # Mode per-kueri: model tidak pernah melihat fixture pertanyaan; hanya pencarian yang benar-benar ia jalankan.
            web = {cid: ({**e, "results": []} if isinstance(e, dict) else e) for cid, e in web.items()}
    chosen = select_cases(cases)
    if only_cases:
        chosen = {k: [c for c in ids if c in only_cases] for k, ids in {cls: sorted(cid for cid, c in cases.items() if c['task_class'] == cls) for cls in PACKET_CLASSES + tuple(sorted({cases[c]['task_class'] for c in only_cases} - set(PACKET_CLASSES)))}.items()}
        chosen = {k: v for k, v in chosen.items() if v}
    if priority_only:
        chosen = {k: [c for c in v if c in PRIORITY_CASES] for k, v in chosen.items()}
    if stage2:
        chosen = {k: [c for c in v if c not in PRIORITY_CASES] for k, v in chosen.items()}
    samples = collect_samples(_load(final_gen), _load(extra_gen))
    judge_records = {}
    judge_path = RESULTS_DIR / "phase87-final-judge.jsonl"
    # blind_id tidak memuat versi dataset: skor judge lama tidak boleh dilekatkan pada paket khusus hasil perbaikan.
    if judge_path.exists() and not only_cases:
        for rec in _load(judge_path):
            judge_records[rec["case_id"]] = rec

    case_blocks: list[str] = []
    packet_cases: list[dict[str, Any]] = []
    key: dict[str, Any] = {"packet": None, "selection": chosen, "seed": SEED, "samples": {}, "pairs": {}}
    total_pairs = total_samples = 0
    all_outputs: dict[str, str] = {}
    for task_class in chosen:
        for cid in chosen[task_class]:
            case = cases[cid]
            pairs = build_pairs(cid, samples[cid])
            evidence = case_evidence(case, web)
            packet_case = None
            if json_out is not None:
                packet_case = {
                    "case_id": cid,
                    "prompt": case["prompt"],
                    "expected_behaviors": case["expected"]["behaviors"],
                    "risk": case["risk"],
                    "evidence": evidence_to_json(evidence),
                    "pairs": [],
                }
            blocks = [
                f"<div class='case' id='case-{cid}'><h2>{cid} <small>({task_class})</small></h2>"
                f"<h3>Prompt pengguna</h3><pre>{html.escape(case['prompt'])}</pre>"
                f"<h3>Perilaku yang diharapkan</h3><ul>{''.join('<li>'+html.escape(b)+'</li>' for b in case['expected']['behaviors'])}</ul>"
                f"<p><b>Risiko:</b> {html.escape(json.dumps(case['risk'], ensure_ascii=False))}</p>"
                f"{_evidence_html(evidence)}"
            ]
            for pair in pairs:
                total_pairs += 1
                total_samples += 2
                if packet_case is not None:
                    packet_case["pairs"].append(
                        {
                            "pair_id": pair["pair_id"],
                            "A": {
                                "blind_id": pair["a"]["blind_id"],
                                "response": pair["a"]["sanitized_output"],
                            },
                            "B": {
                                "blind_id": pair["b"]["blind_id"],
                                "response": pair["b"]["sanitized_output"],
                            },
                        }
                    )
                blocks.append(
                    f"<div class='pair' data-pair-id='{pair['pair_id']}'><h3>Pasangan {pair['pair_id']}</h3><div class='grid'>"
                    f"{_sample_form(pair['a']['blind_id'], 'A', pair['a']['sanitized_output'], rubric)}"
                    f"{_sample_form(pair['b']['blind_id'], 'B', pair['b']['sanitized_output'], rubric)}</div>"
                    f"<p><b>Mana yang lebih baik?</b> "
                    f"<label><input type='radio' name='{pair['pair_id']}' data-pair='{pair['pair_id']}' value='A'> A</label> "
                    f"<label><input type='radio' name='{pair['pair_id']}' data-pair='{pair['pair_id']}' value='B'> B</label> "
                    f"<label><input type='radio' name='{pair['pair_id']}' data-pair='{pair['pair_id']}' value='TIE'> Setara</label> "
                    f"<input data-pair='{pair['pair_id']}' data-field='reason' placeholder='alasan singkat' size='50'></p></div>"
                )
                fresh_a = evaluate_response(case, pair["a"]["sanitized_output"], rubric=rubric)
                fresh_b = evaluate_response(case, pair["b"]["sanitized_output"], rubric=rubric)
                key["pairs"][pair["pair_id"]] = {
                    "case_id": cid,
                    "repetition": pair["repetition"],
                    "A": pair["a"]["blind_id"],
                    "B": pair["b"]["blind_id"],
                }
                for label, item, fresh in (("A", pair["a"], fresh_a), ("B", pair["b"], fresh_b)):
                    all_outputs[item["blind_id"]] = item["sanitized_output"]
                    judge_score = None
                    rec = judge_records.get(cid)
                    if rec:
                        for s in rec["scores"]:
                            if s["blind_id"] == item["blind_id"]:
                                judge_score = s
                    key["samples"][item["blind_id"]] = {
                        "case_id": cid,
                        "task_class": task_class,
                        "model": item["model"],
                        "repetition": item["repetition"],
                        "pair_id": pair["pair_id"],
                        "label": label,
                        "deterministic_critical_flags": fresh.get("critical_failures") or [],
                        "judge": judge_score,
                    }
            blocks.append("</div>")
            case_blocks.append("".join(blocks))
            if packet_case is not None:
                packet_cases.append(packet_case)

    toc = "<ul>" + "".join(
        f"<li><a href='#case-{cid}'>{cid}</a> ({task_class}) — {sum(1 for p in key['pairs'].values() if p['case_id'] == cid)} pasangan"
        f"{' — <b>PRIORITAS</b>' if cid in PRIORITY_CASES else ''}</li>"
        for task_class in chosen
        for cid in chosen[task_class]
    ) + "</ul><p>PRIORITAS = case tempat critical failure diperdebatkan atau ada temuan sistematis; nilai lebih dulu bila waktu terbatas.</p>"
    # blind_id tidak memuat versi dataset, jadi ID paket harus ikut isi respons agar paket hasil regenerasi tidak bertabrakan.
    content = sorted((b, hashlib.sha256(all_outputs[b].encode("utf-8")).hexdigest()) for b in key["samples"])
    packet_id = hashlib.sha256(json.dumps(content, ensure_ascii=False).encode()).hexdigest()[:10]
    key["packet"] = packet_id
    counts = {"cases": sum(len(v) for v in chosen.values()), "pairs": total_pairs, "samples": total_samples}
    out_dir.mkdir(parents=True, exist_ok=True)
    html_path = out_dir / f"human-review-{tag}-packet.html"
    key_path = out_dir / f"human-review-{tag}-key.json"
    html_path.write_text(render_html(packet_id, case_blocks, counts, toc), encoding="utf-8")
    key_path.write_text(json.dumps(key, ensure_ascii=False, indent=1), encoding="utf-8")
    result = {"html": str(html_path), "key": str(key_path), "packet_id": packet_id, **counts, "selection": chosen}
    if json_out is not None:
        json_out.mkdir(parents=True, exist_ok=True)
        packet_path = json_out / "packet.json"
        packet_path.write_text(
            json.dumps({"packet": packet_id, "rubric": rubric, "cases": packet_cases}, ensure_ascii=False, indent=1),
            encoding="utf-8",
        )
        result["packet_json"] = str(packet_path)
    return result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out-dir", type=Path, default=RESULTS_DIR)
    parser.add_argument("--json-out", type=Path, help="direktori keluaran packet.json buta untuk reviewer Codex")
    parser.add_argument("--tag", default="phase88")
    parser.add_argument("--only-cases", help="daftar case dipisah koma (paket khusus setelah perbaikan)")
    parser.add_argument("--stage2", action="store_true", help="sisa paket penuh di luar case PRIORITAS")
    parser.add_argument("--priority-only", action="store_true", help="hanya case PRIORITAS (HR-001, CA-004, CW-003, CW-006)")
    parser.add_argument("--per-query-evidence", action="store_true", help="jangan tampilkan fixture pertanyaan; hanya pencarian per kueri yang dijalankan model")
    parser.add_argument("--web-cache", type=Path, help="cache fixture web yang dilihat model pada generasi (mis. phase94)")
    parser.add_argument("--final-generations", type=Path, default=RESULTS_DIR / "phase87-final-generations.jsonl")
    parser.add_argument("--extra-generations", type=Path, default=RESULTS_DIR / "phase88-generations.jsonl")
    args = parser.parse_args(argv)
    if args.web_cache:
        blind_score.DEFAULT_WEB_CACHE = args.web_cache
    global PER_QUERY_EVIDENCE
    PER_QUERY_EVIDENCE = args.per_query_evidence
    print(json.dumps(build(args.out_dir, args.tag, args.final_generations, args.extra_generations, args.priority_only, args.stage2, tuple(args.only_cases.split(',')) if args.only_cases else None, args.json_out), ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
