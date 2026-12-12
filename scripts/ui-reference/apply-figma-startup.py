#!/usr/bin/env python3
"""Apply the locked Figma startup/welcome checkpoint from e0c59c2.

This script modifies presentation and targeted tests only. It never pushes,
deploys, changes auth logic, or accesses private account data.
The exact Figma SVG is required before any source changes are written.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import xml.etree.ElementTree as ET

BASE = "e0c59c2c80319a3912f98f6625cebeb0d0b27b60"
URL = "https://www.figma.com/api/mcp/asset/4a026039-9ed8-42d8-b779-74a07b561300/9f5cce309fcb2b9c.svg"
ASSET = "Android-App/app/src/main/assets/ui/figma-loading-indicator.svg"
MANIFEST = json.loads("[{\"path\":\"Android-App/app/src/main/assets/scroll.html\",\"sha\":\"ef60dd2edab2672afcc131819cec5f45bcd0ee84\",\"edits\":[[\"<section id=\\\"startup\\\" aria-live=\\\"polite\\\"><p class=\\\"wordmark\\\">Kiro</p><p>Opening Kiro…</p><button id=\\\"startup-retry\\\" hidden>Reload Kiro</button></section>\",\"<section id=\\\"startup\\\" data-presentation=\\\"loading\\\" aria-live=\\\"polite\\\">\\n <div class=\\\"startup-brand\\\"><p class=\\\"wordmark\\\">Kiro</p><p class=\\\"startup-tagline\\\">Your world of play, getting ready.</p></div>\\n <div class=\\\"startup-status\\\"><img class=\\\"startup-indicator\\\" src=\\\"ui/figma-loading-indicator.svg\\\" width=\\\"35\\\" height=\\\"7\\\" alt=\\\"\\\"><p class=\\\"startup-message\\\">Loading essentials…</p><p class=\\\"startup-detail\\\">Getting everything ready for you.</p><button id=\\\"startup-retry\\\" hidden>Reload Kiro</button></div>\\n</section>\"]]},{\"path\":\"Android-App/app/src/main/assets/kiro-ui.css\",\"sha\":\"6fa5dd7e634d7a95680e523afee6fe0ced44f9ec\",\"edits\":[[\"/* Startup uses the same canvas and never sizes from the WebView layout viewport. */\\n#startup { position:fixed; inset:0; min-height:0; display:flex; flex-direction:column; justify-content:center; align-items:center; gap:10px; padding:24px; background:var(--auth-canvas); color:var(--auth-text); text-align:center; }\\n#startup .wordmark { margin:0; color:var(--auth-text); font-size:36px; }\\n#startup p { margin:0; color:var(--auth-hint); font-size:14px; line-height:1.4; }\\n#startup p:nth-of-type(2)::after { content:\\\"\\\"; display:inline-block; width:10px; height:10px; margin-left:8px; border:2px solid var(--auth-hint); border-top-color:var(--auth-text); border-radius:50%; vertical-align:-1px; animation:auth-spin .9s linear infinite; }\\n#startup button { width:auto; min-height:44px; margin:4px 0 0; padding:0 22px; border-radius:999px; background:transparent; border:1px solid var(--auth-outline); color:var(--auth-outline); font:600 14px system-ui,sans-serif; }\",\"/* Locked Figma frames 27:60 and 27:97. The Android host owns actual system bars.\\n   Use the content region (775 logical px), not a fixed 390x844 screenshot. */\\n#startup {\\n position:fixed; inset:0; min-height:0; display:block; padding:0;\\n overflow:auto; background:#000; color:#f5f5f5; text-align:center;\\n font-family:Inter,system-ui,sans-serif;\\n}\\n#startup .startup-brand, #startup .startup-status {\\n position:absolute; left:50%; transform:translateX(-50%); width:min(calc(100% - 52px),338px);\\n display:flex; flex-direction:column; align-items:center; min-width:0;\\n}\\n#startup .startup-brand { top:31.741935%; gap:12px; }\\n#startup .startup-status { top:74.580645%; gap:14px; }\\n#startup p { margin:0; line-height:1.2; overflow-wrap:anywhere; }\\n#startup .wordmark { color:#f5f5f5; font:700 42px/1.2 Inter,system-ui,sans-serif; letter-spacing:normal; }\\n#startup .startup-tagline { color:#a8a8a8; font-size:15px; font-weight:400; }\\n#startup[data-presentation=\\\"welcome\\\"] .startup-tagline { font-size:20px; font-weight:600; }\\n#startup .startup-indicator { display:block; width:35px; height:7px; flex:none; }\\n#startup .startup-message { color:#f5f5f5; font-size:15px; font-weight:600; }\\n#startup .startup-detail { color:#a8a8a8; font-size:13px; font-weight:400; }\\n#startup button { min-height:44px; margin:0; padding:0 22px; border-radius:999px; background:transparent; border:1px solid var(--auth-outline); color:var(--auth-outline); font:600 14px Inter,system-ui,sans-serif; }\\n@media (max-height:560px) {\\n #startup { display:flex; flex-direction:column; justify-content:space-evenly; align-items:center; gap:20px; padding:20px 0; }\\n #startup .startup-brand, #startup .startup-status { position:static; transform:none; flex:none; }\\n}\"],[\" #startup p:nth-of-type(2)::after { animation:none; }\\n\",\"\"]]},{\"path\":\"Android-App/app/src/main/assets/scroll.js\",\"sha\":\"0243a58b06a86105ef61e9d97e8eb006de0f7afa\",\"edits\":[[\"function setAuthState(next){\",\"function setStartupPresentation(mode){\\n const startup=$('#startup'),welcome=mode==='welcome';\\n startup.dataset.presentation=welcome?'welcome':'loading';\\n startup.querySelector('.startup-tagline').textContent=welcome?'Welcome back':'Your world of play, getting ready.';\\n startup.querySelector('.startup-message').textContent=welcome?'Getting your feed ready…':'Loading essentials…';\\n startup.querySelector('.startup-detail').textContent=welcome?'Just a moment.':'Getting everything ready for you.';\\n}\\nfunction setAuthState(next){\"],[\"async function access(next){\",\"async function access(next,{returning=false}={}){\"],[\" setAuthState('restoring');notifyNative();\",\" setStartupPresentation(returning&&auth.hosted&&next?.verified&&!next.challenge?'welcome':'loading');\\n setAuthState('restoring');notifyNative();\"],[\" setAuthState('restoring');authBusy=true;\",\" setStartupPresentation('loading');setAuthState('restoring');authBusy=true;\"],[\"measure('restoreMs',started);await access(next);\",\"measure('restoreMs',started);await access(next,{returning:true});\"]]},{\"path\":\"Backend/web/version-shell.cjs\",\"sha\":\"c4aba0aa85220d257064c17986c9f6247e1f7340\",\"edits\":[[\"\\\\.(?:js|css))\",\"\\\\.(?:js|css|svg))\",2]]},{\"path\":\"server.cjs\",\"sha\":\"6478091bc7b334bbfd275663fe3f0447834b3209\",\"edits\":[[\"'.webp':'image/webp'\",\"'.webp':'image/webp','.svg':'image/svg+xml'\"],[\"\\\\.(html|js|css|webp)$\",\"\\\\.(html|js|css|webp|svg)$\"]]},{\"path\":\"tests/auth-presentation.cjs\",\"sha\":\"116fefe3feba3b0020e777dc5e596be424f254ef\",\"edits\":[[\"? 'new Promise(resolve=>{window.finishRestore=resolve})' : flow === 'verify'\",\"? 'new Promise(resolve=>{window.finishRestore=resolve})' : flow === 'welcome' ? 'account' : flow === 'verify'\"],[\"if(path==='session-bootstrap') return {complete:false,uid:'fixture'};\",\"if(path==='session-bootstrap') return ${flow === 'welcome' ? 'new Promise(resolve=>{window.finishBootstrap=resolve})' : \\\"{complete:false,uid:'fixture'}\\\"};\"],[\"assert.equal(await css(page, '#startup', 'background-color'), CANVAS);\",\"assert.equal(await css(page, '#startup', 'background-color'), 'rgb(0, 0, 0)');\"],[\"assert.equal(await css(page, '#startup .wordmark', 'color'), TEXT);\",\"assert.equal(await css(page, '#startup .wordmark', 'color'), 'rgb(245, 245, 245)');\"],[\"assert.equal(await css(page, '#startup p:nth-of-type(2)', 'color'), HINT);\",\"assert.equal(await css(page, '#startup .startup-tagline', 'color'), 'rgb(168, 168, 168)');\\n      assert.equal(await page.locator('.startup-message').textContent(), 'Loading essentials…');\\n      await page.waitForFunction(()=>document.querySelector('.startup-indicator')?.naturalWidth>0);\"],[\"    console.log('PASS auth palette, recovery, verification, TOTP geometry, overflow, keyboard safety, hierarchy and startup');\",\"    // A restored, verified Firebase identity shows the welcome state during the existing bootstrap.\\n    {\\n      const {page}=await authPage(browser,'welcome');\\n      await page.waitForFunction(()=>typeof window.finishBootstrap==='function');\\n      assert.equal(await page.locator('#startup').getAttribute('data-presentation'),'welcome');\\n      assert.equal(await page.locator('.startup-tagline').textContent(),'Welcome back');\\n      assert.equal(await page.locator('.startup-message').textContent(),'Getting your feed ready…');\\n      assert.equal(await page.locator('#shell').isVisible(),false);\\n      assert.equal(await page.locator('#startup-retry').isVisible(),false);\\n      await assertNoOverflow(page,'welcome');\\n      await page.evaluate(()=>window.finishBootstrap({complete:false,uid:'fixture'}));\\n      await page.locator('#login').waitFor({state:'visible'});\\n      assert.equal(await page.locator('#startup').isVisible(),false);\\n      await page.close();\\n    }\\n    console.log('PASS auth palette, recovery, verification, TOTP geometry, overflow, keyboard safety, hierarchy and startup');\"]]}]")

def run(*args, cwd=None):
    return subprocess.check_output(args, cwd=cwd, text=True).strip()

def blob_sha(data):
    return hashlib.sha1(("blob " + str(len(data)) + "\0").encode() + data).hexdigest()

def validate_svg(data):
    if len(data) > 100_000 or b"<!DOCTYPE" in data.upper():
        raise SystemExit("Unexpected SVG size or document type; no changes made.")
    try:
        root = ET.fromstring(data)
    except ET.ParseError:
        raise SystemExit("Not an SVG export; no changes made.")
    if root.tag.split("}")[-1] != "svg":
        raise SystemExit("Not an SVG export; no changes made.")
    for node in root.iter():
        if node.tag.split("}")[-1].lower() in {"script", "foreignobject"}:
            raise SystemExit("Unexpected active SVG content; no changes made.")
        for key, value in node.attrib.items():
            local = key.split("}")[-1].lower()
            if local.startswith("on") or (local == "href" and not value.startswith("#")):
                raise SystemExit("Unexpected active/external SVG content; no changes made.")
    return data

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--indicator", type=Path, help="Exact Figma loading-indicator SVG exported from node 27:91")
    parser.add_argument("--check", action="store_true", help="Validate preconditions and asset; write nothing")
    args = parser.parse_args()
    root = Path(run("git", "rev-parse", "--show-toplevel"))
    if run("git", "branch", "--show-current", cwd=root) != "feat/figma-final-ui":
        raise SystemExit("Switch to feat/figma-final-ui first; no changes made.")
    subprocess.check_call(["git", "merge-base", "--is-ancestor", BASE, "HEAD"], cwd=root)
    if run("git", "status", "--porcelain", cwd=root):
        raise SystemExit("Working tree is not clean; preserve your existing work first.")
    pending = {}
    for record in MANIFEST:
        p = root / record["path"]
        original = p.read_bytes()
        if blob_sha(original) != record["sha"]:
            raise SystemExit("Source differs from reviewed baseline: " + str(p) + "; no changes made.")
        content = original.decode("utf-8")
        for edit in record["edits"]:
            before, after = edit[:2]
            count = edit[2] if len(edit) == 3 else 1
            if content.count(before) != count:
                raise SystemExit("Replacement mismatch: " + str(p) + "; no changes made.")
            content = content.replace(before, after)
        pending[p] = content.encode("utf-8")
    asset_path = root / ASSET
    if asset_path.exists():
        raise SystemExit("Asset already exists; refusing to overwrite.")
    if args.indicator:
        data = args.indicator.read_bytes()
    else:
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / "indicator.svg"
            try:
                subprocess.check_call(["curl", "-fL", "--connect-timeout", "10", "--max-time", "30", URL, "-o", str(dest)])
            except (OSError, subprocess.CalledProcessError):
                raise SystemExit("Figma download failed. Export the exact loading-indicator layer 27:91 as SVG and rerun with --indicator /path/to/export.svg. No source files changed.")
            data = dest.read_bytes()
    pending[asset_path] = validate_svg(data)
    if args.check:
        print("PASS: source anchors and exact asset input validated; no files written.")
        return
    for p, content in pending.items():
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(content)
    print("Applied startup/welcome presentation to", len(pending), "files.")
    print("Run git diff --check, node tests/auth-presentation.cjs, node tests/startup-recovery.cjs and the existing deployed-player tests.")
    print("No commit, push or deployment performed. Review and render on Android before acceptance.")

if __name__ == "__main__":
    main()
