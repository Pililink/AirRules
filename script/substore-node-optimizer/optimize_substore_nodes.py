#!/usr/bin/env python3
"""
定时从 Sub-Store 拉取指定订阅节点，通过本地临时 Mihomo 内核并发实测
（连通性 + 多轮延迟中位数 + 丢包率 + 可选 Google/NotebookLM 地区解锁），
按「零丢包优先 + 延迟升序」筛选排序后，自动回写到 Sub-Store 的本地订阅（source: local）。

适用平台：macOS（Mac mini）/ Linux / Windows。
依赖：Python 3.9+、PyYAML、curl、mihomo 可执行文件。
"""

from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import json
import os
import re
import shutil
import signal
import socket
import statistics
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

try:
    import yaml
except ImportError:
    print(
        "缺少 PyYAML，请先安装：pip3 install pyyaml  或使用  uv run --with pyyaml ...",
        file=sys.stderr,
    )
    sys.exit(2)


DEFAULT_PROBE_URL = "https://www.gstatic.com/generate_204"
DEFAULT_GOOGLE_PROBE_URL = "https://notebooklm.google.com/"
DEFAULT_OPENAI_PROBE_URL = (
    "https://ios.chat.openai.com/public-api/mobile/server_status/v1"
)
DEFAULT_YT_GFE_PROBE_URL = "https://www.youtube.com/premium"
CHROME_UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
RESTRICTED_GFE_GLS = {"CN", "HK", "MO", "RU", "BY", "IR", "KP", "SY", "CU"}
DEFAULT_SKIP_REGEX = (
    r"剩余流量|距离下次重置|套餐到期|永久地址|无法更新|请勿连接|官网|过期|重置|公告|跳转域名"
)


def find_mihomo(explicit: str | None) -> str:
    if explicit:
        if os.path.isfile(explicit):
            return explicit
        raise FileNotFoundError(f"指定的 mihomo 不存在: {explicit}")

    candidates = [
        shutil.which("mihomo"),
        shutil.which("verge-mihomo"),
        shutil.which("clash-meta"),
        "/opt/homebrew/bin/mihomo",
        "/usr/local/bin/mihomo",
        "/usr/bin/mihomo",
        r"C:\Program Files\Clash Verge\verge-mihomo.exe",
        r"C:\Program Files\Clash Verge\verge-mihomo-alpha.exe",
        os.path.expandvars(r"%LOCALAPPDATA%\Programs\Clash Verge\verge-mihomo.exe"),
    ]
    for path in candidates:
        if path and os.path.isfile(path):
            return path
    raise FileNotFoundError(
        "未找到 mihomo 可执行文件。macOS 可执行 `brew install mihomo`，或用 --mihomo 指定路径。"
    )


def find_curl() -> str:
    curl = shutil.which("curl.exe") if os.name == "nt" else shutil.which("curl")
    if not curl:
        curl = shutil.which("curl")
    if not curl:
        raise FileNotFoundError("未找到 curl 可执行文件。")
    return curl


def alloc_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def http_json(
    method: str,
    url: str,
    payload: dict[str, Any] | None = None,
    timeout: float = 20.0,
) -> tuple[int, Any]:
    data = (
        json.dumps(payload, ensure_ascii=False).encode("utf-8")
        if payload is not None
        else None
    )
    headers = {"User-Agent": "AirRules-NodeOptimizer/1.0"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read().decode("utf-8", errors="replace")
            return resp.status, (json.loads(body) if body.strip() else {})
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        return e.code, body


def fetch_substore_nodes(base_url: str, sub_names: list[str]) -> list[dict[str, Any]]:
    base = base_url.rstrip("/")
    all_nodes: list[dict[str, Any]] = []
    seen_endpoints: set[tuple[str, str, int]] = set()
    used_names: set[str] = set()

    for sub_name in sub_names:
        enc = urllib.parse.quote(sub_name.strip(), safe="")
        url = f"{base}/download/{enc}?target=ClashMeta&noCache=true"
        req = urllib.request.Request(url, headers={"User-Agent": "clash.meta"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
        doc = yaml.safe_load(raw) or {}
        proxies = doc.get("proxies") or []
        print(f"[拉取] {sub_name}: 获取 {len(proxies)} 个节点")
        for p in proxies:
            if not isinstance(p, dict):
                continue
            name = str(p.get("name") or "").strip()
            server = str(p.get("server") or "").strip()
            port = p.get("port")
            if not name or not server or not port:
                continue
            key = (name, server, int(port))
            if key in seen_endpoints:
                continue
            seen_endpoints.add(key)

            unique_name = name
            suffix = 2
            while unique_name in used_names:
                unique_name = f"{name} #{suffix}"
                suffix += 1
            used_names.add(unique_name)
            node_copy = dict(p)
            node_copy["name"] = unique_name
            all_nodes.append(node_copy)

    return all_nodes


class MihomoWorker:
    def __init__(self, mihomo_bin: str, work_dir: Path, proxies: list[dict[str, Any]]):
        self.mihomo_bin = mihomo_bin
        self.work_dir = work_dir
        self.mix_port = alloc_free_port()
        self.ctl_port = alloc_free_port()
        self.proxy_url = f"http://127.0.0.1:{self.mix_port}"
        self.ctl_url = f"http://127.0.0.1:{self.ctl_port}"
        self.proc: subprocess.Popen[bytes] | None = None

        self.work_dir.mkdir(parents=True, exist_ok=True)
        cfg = {
            "mixed-port": self.mix_port,
            "external-controller": f"127.0.0.1:{self.ctl_port}",
            "mode": "rule",
            "log-level": "silent",
            "ipv6": False,
            "proxies": proxies,
            "proxy-groups": [
                {
                    "name": "TEST",
                    "type": "select",
                    "proxies": [p["name"] for p in proxies],
                }
            ],
            "rules": ["MATCH,TEST"],
        }
        self.cfg_path = self.work_dir / "config.yaml"
        self.cfg_path.write_text(
            yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False),
            encoding="utf-8",
        )

    def start(self) -> None:
        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        self.proc = subprocess.Popen(
            [self.mihomo_bin, "-d", str(self.work_dir), "-f", str(self.cfg_path)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=creationflags,
        )
        deadline = time.monotonic() + 15.0
        while time.monotonic() < deadline:
            if self.proc.poll() is not None:
                raise RuntimeError(f"临时 mihomo 提前退出 (code={self.proc.returncode})")
            try:
                st, _ = http_json("GET", f"{self.ctl_url}/version", timeout=1.5)
                if st == 200:
                    return
            except Exception:
                pass
            time.sleep(0.2)
        self.stop()
        raise TimeoutError(f"临时 mihomo 启动超时 (ctl={self.ctl_url})")

    def select_node(self, node_name: str) -> None:
        st, body = http_json(
            "PUT",
            f"{self.ctl_url}/proxies/TEST",
            {"name": node_name},
            timeout=5.0,
        )
        if st not in (200, 204):
            raise RuntimeError(f"切换测试节点失败 {node_name}: HTTP {st} {body}")

    def stop(self) -> None:
        if self.proc and self.proc.poll() is None:
            try:
                self.proc.terminate()
                self.proc.wait(timeout=3)
            except Exception:
                try:
                    self.proc.kill()
                except Exception:
                    pass


def probe_http_once(
    curl_bin: str, proxy_url: str, url: str, timeout_s: float
) -> tuple[bool, int | None, int]:
    """返回 (ok, latency_ms, http_code)。"""
    cmd = [
        curl_bin,
        "-sS",
        "-o",
        os.devnull,
        "-w",
        "%{http_code} %{time_starttransfer}",
        "--max-time",
        f"{timeout_s:.1f}",
        "--proxy",
        proxy_url,
        url,
    ]
    try:
        res = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout_s + 3.0,
        )
    except subprocess.TimeoutExpired:
        return False, None, 0

    parts = res.stdout.strip().split()
    if len(parts) < 2:
        return False, None, 0
    try:
        code = int(parts[0])
        ttfb_ms = max(1, int(round(float(parts[1]) * 1000)))
    except ValueError:
        return False, None, 0

    ok = 200 <= code < 400
    return ok, (ttfb_ms if ok else None), code


def probe_google_region(
    curl_bin: str, proxy_url: str, google_url: str, timeout_s: float
) -> tuple[str, str]:
    """检测节点是否被 Google (notebooklm) 判为 unsupported。返回 (status, detail)。"""
    cmd = [
        curl_bin,
        "-sS",
        "-o",
        os.devnull,
        "-D",
        "-",
        "-w",
        "\n__HTTP_CODE__:%{http_code}\n",
        "--max-time",
        f"{timeout_s:.1f}",
        "--proxy",
        proxy_url,
        google_url,
    ]
    try:
        res = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout_s + 3.0,
        )
    except subprocess.TimeoutExpired:
        return "TIMEOUT", "timeout"

    text = res.stdout
    code_match = re.search(r"__HTTP_CODE__:(\d+)", text)
    code = int(code_match.group(1)) if code_match else 0
    if code == 0:
        return "TIMEOUT", "http 000"

    locs = [
        line.split(":", 1)[1].strip()
        for line in text.splitlines()
        if line.lower().startswith("location:")
    ]
    loc_joined = " ".join(locs)
    if "unsupported" in loc_joined.lower():
        return "UNSUPPORTED", loc_joined
    if locs:
        return "OK", loc_joined
    if 200 <= code < 400:
        return "OK", f"HTTP {code}"
    return "ERROR", f"HTTP {code}"


def probe_openai_gate(
    curl_bin: str, proxy_url: str, openai_url: str, timeout_s: float
) -> tuple[str, str]:
    """检测 OpenAI 区域状态门（ios.chat.openai.com/public-api/mobile/server_status/v1 == 200）。"""
    cmd = [
        curl_bin,
        "-sS",
        "-o",
        os.devnull,
        "-w",
        "%{http_code}",
        "--max-time",
        f"{timeout_s:.1f}",
        "--proxy",
        proxy_url,
        "-A",
        CHROME_UA,
        openai_url,
    ]
    try:
        res = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout_s + 3.0,
        )
    except subprocess.TimeoutExpired:
        return "TIMEOUT", "timeout"

    code_str = res.stdout.strip()
    try:
        code = int(code_str)
    except ValueError:
        return "TIMEOUT", "http 000"
    if code == 200:
        return "OK", "HTTP 200"
    if code == 0:
        return "TIMEOUT", "http 000"
    return f"HTTP_{code}", f"HTTP {code}"


def probe_youtube_gfe(
    curl_bin: str, proxy_url: str, yt_url: str, timeout_s: float
) -> tuple[str, str]:
    """检测 Google GFE 防送中（YouTube Premium 页面可用性与 INNERTUBE_CONTEXT_GL）。"""
    cmd = [
        curl_bin,
        "-sS",
        "-L",
        "--max-time",
        f"{timeout_s:.1f}",
        "--proxy",
        proxy_url,
        "-A",
        CHROME_UA,
        "-H",
        "Accept-Language: en-US,en;q=0.9",
        yt_url,
    ]
    try:
        res = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout_s + 3.0,
        )
    except subprocess.TimeoutExpired:
        return "TIMEOUT", "timeout"

    html = res.stdout or ""
    if res.returncode != 0 or not html:
        return "TIMEOUT", f"rc={res.returncode}"
    unavail = ("not available in your country" in html) or (
        "在您所在的国家/地区不可用" in html
    )
    gls = re.findall(r'"INNERTUBE_CONTEXT_GL":"([A-Z]{2})"', html)
    gl = gls[0] if gls else "UNKNOWN"
    if unavail or gl in RESTRICTED_GFE_GLS:
        return "UNSUPPORTED", f"unavail={unavail},gl={gl}"
    return "OK", f"gl={gl}"


def test_single_node(
    worker: MihomoWorker,
    curl_bin: str,
    node: dict[str, Any],
    probe_url: str,
    rounds: int,
    timeout_s: float,
    check_google: bool,
    google_url: str,
    check_openai: bool = False,
    openai_url: str = DEFAULT_OPENAI_PROBE_URL,
    check_youtube_gfe: bool = False,
    yt_gfe_url: str = DEFAULT_YT_GFE_PROBE_URL,
) -> dict[str, Any]:
    name = node["name"]
    worker.select_node(name)

    latencies: list[int] = []
    for r in range(rounds):
        ok, ms, _ = probe_http_once(curl_bin, worker.proxy_url, probe_url, timeout_s)
        if ok and ms is not None:
            latencies.append(ms)
        elif r == 0 and rounds > 1:
            # 首轮即失败时再补测 1 次以区分偶发与彻底失活；连续 2 次失败则提前放弃
            ok2, ms2, _ = probe_http_once(
                curl_bin, worker.proxy_url, probe_url, timeout_s
            )
            if ok2 and ms2 is not None:
                latencies.append(ms2)
            else:
                break

    ok_cnt = len(latencies)
    loss_cnt = rounds - ok_cnt
    median_ms = int(round(statistics.median(latencies))) if latencies else 99999
    max_ms = max(latencies) if latencies else 99999

    google_status = "SKIP"
    google_detail = ""
    if check_google:
        if ok_cnt > 0:
            google_status, google_detail = probe_google_region(
                curl_bin, worker.proxy_url, google_url, max(timeout_s, 10.0)
            )
        else:
            google_status = "DEAD"

    openai_status = "SKIP"
    openai_detail = ""
    if check_openai:
        if ok_cnt > 0:
            openai_status, openai_detail = probe_openai_gate(
                curl_bin, worker.proxy_url, openai_url, max(timeout_s, 8.0)
            )
        else:
            openai_status = "DEAD"

    yt_gfe_status = "SKIP"
    yt_gfe_detail = ""
    if check_youtube_gfe:
        if ok_cnt > 0:
            yt_gfe_status, yt_gfe_detail = probe_youtube_gfe(
                curl_bin, worker.proxy_url, yt_gfe_url, max(timeout_s, 10.0)
            )
        else:
            yt_gfe_status = "DEAD"

    return {
        "node": node,
        "name": name,
        "ok_cnt": ok_cnt,
        "rounds": rounds,
        "loss_cnt": loss_cnt,
        "latencies": latencies,
        "median_ms": median_ms,
        "max_ms": max_ms,
        "google": google_status,
        "google_detail": google_detail,
        "openai": openai_status,
        "openai_detail": openai_detail,
        "yt_gfe": yt_gfe_status,
        "yt_gfe_detail": yt_gfe_detail,
    }


def push_to_substore_local_sub(
    base_url: str,
    target_name: str,
    proxies: list[dict[str, Any]],
    remark: str,
) -> None:
    base = base_url.rstrip("/")
    enc = urllib.parse.quote(target_name, safe="")
    yaml_content = yaml.safe_dump(
        {"proxies": proxies}, allow_unicode=True, sort_keys=False
    )

    st, res = http_json("GET", f"{base}/api/sub/{enc}", timeout=20.0)
    if st == 200 and isinstance(res, dict) and res.get("status") == "success":
        existing = res["data"]
        existing["source"] = "local"
        existing["url"] = ""
        existing["content"] = yaml_content
        existing["remark"] = remark
        existing["noCache"] = True
        pst, pres = http_json("PATCH", f"{base}/api/sub/{enc}", existing, timeout=30.0)
        if pst != 200 or not (isinstance(pres, dict) and pres.get("status") == "success"):
            raise RuntimeError(f"PATCH /api/sub/{target_name} 失败: HTTP {pst} {pres}")
        print(f"[Sub-Store] 已更新本地订阅 '{target_name}'（{len(proxies)} 个节点）")
        return

    # 订阅不存在时自动创建
    new_sub = {
        "name": target_name,
        "displayName": "",
        "form": "",
        "remark": remark,
        "mergeSources": "",
        "ignoreFailedRemoteSub": False,
        "passThroughUA": False,
        "icon": "",
        "isIconColor": True,
        "process": [
            {
                "type": "Quick Setting Operator",
                "args": {
                    "useless": "DISABLED",
                    "udp": "DEFAULT",
                    "scert": "DEFAULT",
                    "tfo": "DEFAULT",
                    "vmess aead": "DEFAULT",
                    "reuse": "DEFAULT",
                    "block-quic": "DEFAULT",
                    "ecn": "DEFAULT",
                    "ip-version": "DEFAULT",
                },
            }
        ],
        "source": "local",
        "url": "",
        "content": yaml_content,
        "ua": "",
        "noCache": True,
        "tag": [],
        "subscriptionTags": [],
        "display-name": "",
    }
    pst, pres = http_json("POST", f"{base}/api/subs", new_sub, timeout=30.0)
    if pst not in (200, 201) or not (
        isinstance(pres, dict) and pres.get("status") == "success"
    ):
        raise RuntimeError(f"POST /api/subs 创建 '{target_name}' 失败: HTTP {pst} {pres}")
    print(f"[Sub-Store] 已创建本地订阅 '{target_name}'（{len(proxies)} 个节点）")


def run_job(job: dict[str, Any], mihomo_bin: str, curl_bin: str, dry_run: bool) -> bool:
    base_url = job["substore_base_url"]
    sources = job["sources"]
    target = job["target"]
    include_re = re.compile(job["filter"]) if job.get("filter") else None
    exclude_re = re.compile(job["exclude"]) if job.get("exclude") else None
    skip_re = re.compile(job.get("skip_info_regex", DEFAULT_SKIP_REGEX))
    parallel = int(job.get("parallel", 4))
    rounds = int(job.get("rounds", 3))
    timeout_s = float(job.get("timeout", 5.0))
    max_loss = int(job.get("max_loss", 0))
    max_ms = int(job.get("max_ms", 1500))
    min_nodes = int(job.get("min_nodes", 3))
    check_google = bool(job.get("check_google", False))
    check_openai = bool(job.get("check_openai", False))
    check_youtube_gfe = bool(job.get("check_youtube_gfe", False))
    probe_url = str(job.get("probe_url", DEFAULT_PROBE_URL))
    google_url = str(job.get("google_probe_url", DEFAULT_GOOGLE_PROBE_URL))
    openai_url = str(job.get("openai_probe_url", DEFAULT_OPENAI_PROBE_URL))
    yt_gfe_url = str(job.get("youtube_gfe_probe_url", DEFAULT_YT_GFE_PROBE_URL))

    print(
        f"\n================ 任务: {','.join(sources)} -> {target} "
        f"(rounds={rounds}, max_loss={max_loss}, max_ms={max_ms}, "
        f"check_google={check_google}, check_openai={check_openai}, "
        f"check_youtube_gfe={check_youtube_gfe}) ================"
    )

    nodes = fetch_substore_nodes(base_url, sources)
    filtered: list[dict[str, Any]] = []
    for n in nodes:
        name = n["name"]
        if skip_re.search(name):
            continue
        if include_re and not include_re.search(name):
            continue
        if exclude_re and exclude_re.search(name):
            continue
        filtered.append(n)

    if not filtered:
        print("[警告] 预过滤后无待测节点，跳过更新。")
        return False

    worker_cnt = max(1, min(parallel, len(filtered)))
    print(f"[测试] 待测 {len(filtered)} 个节点，启动 {worker_cnt} 个临时 mihomo 实例...")

    t0 = time.monotonic()
    results: list[dict[str, Any]] = []

    with tempfile.TemporaryDirectory(prefix="substore_opt_") as tmp:
        tmp_path = Path(tmp)
        workers = [
            MihomoWorker(mihomo_bin, tmp_path / f"w{i}", filtered)
            for i in range(worker_cnt)
        ]
        try:
            for w in workers:
                w.start()

            # 轮询分配节点给各 worker，每个 worker 严格串行测分配到的节点
            buckets: list[list[dict[str, Any]]] = [[] for _ in range(worker_cnt)]
            for idx, node in enumerate(filtered):
                buckets[idx % worker_cnt].append(node)

            def run_worker_bucket(
                w: MihomoWorker, bucket: list[dict[str, Any]]
            ) -> list[dict[str, Any]]:
                out = []
                for n in bucket:
                    r = test_single_node(
                        w,
                        curl_bin,
                        n,
                        probe_url,
                        rounds,
                        timeout_s,
                        check_google,
                        google_url,
                        check_openai=check_openai,
                        openai_url=openai_url,
                        check_youtube_gfe=check_youtube_gfe,
                        yt_gfe_url=yt_gfe_url,
                    )
                    out.append(r)
                return out

            with concurrent.futures.ThreadPoolExecutor(max_workers=worker_cnt) as ex:
                futs = [
                    ex.submit(run_worker_bucket, w, b)
                    for w, b in zip(workers, buckets)
                ]
                for fut in concurrent.futures.as_completed(futs):
                    results.extend(fut.result())
        finally:
            for w in workers:
                w.stop()

    elapsed = time.monotonic() - t0

    passed: list[dict[str, Any]] = []
    dropped: list[dict[str, Any]] = []
    for r in results:
        ok = (
            r["ok_cnt"] > 0
            and r["loss_cnt"] <= max_loss
            and r["median_ms"] <= max_ms
            and (not check_google or r["google"] == "OK")
            and (not check_openai or r["openai"] == "OK")
            and (not check_youtube_gfe or r["yt_gfe"] == "OK")
        )
        if ok:
            passed.append(r)
        else:
            dropped.append(r)

    passed.sort(key=lambda r: (r["loss_cnt"], r["median_ms"], r["max_ms"]))
    dropped.sort(key=lambda r: (r["loss_cnt"], r["median_ms"]))

    print(
        f"\n[结果] 耗时 {elapsed:.1f}s | 通过 {len(passed)}/{len(results)} | 剔除 {len(dropped)}"
    )
    print("  --- 通过（已按 丢包/中位延迟 排序，将按此顺序写入）---")
    for idx, r in enumerate(passed, 1):
        g_col = f" google={r['google']}" if check_google else ""
        o_col = f" openai={r['openai']}" if check_openai else ""
        y_col = f" yt_gfe={r['yt_gfe']}({r['yt_gfe_detail']})" if check_youtube_gfe else ""
        print(
            f"  {idx:2d}. {r['name']:<34s} ok={r['ok_cnt']}/{r['rounds']} "
            f"med={r['median_ms']:4d}ms max={r['max_ms']:4d}ms samples={r['latencies']}{g_col}{o_col}{y_col}"
        )

    if dropped:
        print("  --- 剔除 ---")
        for r in dropped:
            g_col = f" google={r['google']}" if check_google else ""
            o_col = f" openai={r['openai']}" if check_openai else ""
            y_col = f" yt_gfe={r['yt_gfe']}({r['yt_gfe_detail']})" if check_youtube_gfe else ""
            med_s = f"{r['median_ms']}ms" if r["ok_cnt"] > 0 else "DEAD"
            print(
                f"   x  {r['name']:<34s} ok={r['ok_cnt']}/{r['rounds']} "
                f"med={med_s:<6s}{g_col}{o_col}{y_col}"
            )

    if len(passed) < min_nodes:
        print(
            f"[熔断] 通过节点数 {len(passed)} < min_nodes({min_nodes})，拒绝覆盖 Sub-Store '{target}'！"
        )
        return False

    if dry_run:
        print(f"[DRY-RUN] 演练模式，未写入 Sub-Store '{target}'。")
        return True

    now_str = dt.datetime.now().strftime("%Y-%m-%d %H:%M")
    remark = (
        f"auto {now_str} | {len(passed)}/{len(results)} OK "
        f"| top={passed[0]['name']} ({passed[0]['median_ms']}ms)"
    )
    push_to_substore_local_sub(
        base_url, target, [r["node"] for r in passed], remark
    )
    return True


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(
        description="从 Sub-Store 拉取节点、用临时 Mihomo 批量测速/测解锁、排序回写 Sub-Store 本地订阅"
    )
    p.add_argument(
        "--config",
        help="多任务 YAML 配置文件路径（见 jobs.example.yaml）",
    )
    p.add_argument(
        "--base-url",
        default=os.environ.get("SUBSTORE_BASE_URL", ""),
        help="Sub-Store 基础地址（含路径密钥），默认读环境变量 SUBSTORE_BASE_URL",
    )
    p.add_argument("--source", help="源订阅名，多个用英文逗号分隔，如 sub-a 或 sub-a,sub-b")
    p.add_argument("--target", help="写入的 Sub-Store 本地订阅名，如 ai-google")
    p.add_argument("--filter", help="仅测试名称匹配该正则的节点")
    p.add_argument("--exclude", help="排除名称匹配该正则的节点")
    p.add_argument("--parallel", type=int, default=4, help="并发临时 mihomo 数（默认 4）")
    p.add_argument("--rounds", type=int, default=3, help="单节点延迟测速轮数（默认 3）")
    p.add_argument("--timeout", type=float, default=5.0, help="单次探活超时秒数（默认 5.0）")
    p.add_argument("--max-loss", type=int, default=0, help="允许最大丢包次数（默认 0，要求全通）")
    p.add_argument("--max-ms", type=int, default=1500, help="允许最大中位延迟 ms（默认 1500）")
    p.add_argument("--min-nodes", type=int, default=3, help="防清空熔断最小通过节点数（默认 3）")
    p.add_argument(
        "--check-google",
        action="store_true",
        help="开启 Google/NotebookLM 地区解锁检测，只保留非 unsupported 节点",
    )
    p.add_argument(
        "--check-openai",
        action="store_true",
        help="开启 OpenAI 区域状态门检测（ios.chat.openai.com == 200）",
    )
    p.add_argument(
        "--check-youtube-gfe",
        action="store_true",
        help="开启 YouTube Premium Google GFE 防送中检测（unavail==False 且 GL 非受限区）",
    )
    p.add_argument("--mihomo", help="指定 mihomo 可执行文件路径")
    p.add_argument(
        "--interval-seconds",
        type=int,
        default=int(os.environ.get("RUN_INTERVAL_SECONDS", "0") or "0"),
        help="循环执行间隔（秒），0 表示单次运行后退出（Docker 定时模式可设 21600 = 6 小时）",
    )
    p.add_argument("--dry-run", action="store_true", help="仅测速打印结果，不写入 Sub-Store")
    return p.parse_args()


def load_jobs(args: argparse.Namespace) -> list[dict[str, Any]]:
    jobs: list[dict[str, Any]] = []
    if args.config:
        cfg = yaml.safe_load(Path(args.config).read_text(encoding="utf-8")) or {}
        default_base = (
            args.base_url
            or cfg.get("substore_base_url")
            or os.environ.get("SUBSTORE_BASE_URL", "")
        )
        defaults = cfg.get("defaults") or {}
        for j in cfg.get("jobs") or []:
            merged = dict(defaults)
            merged.update(j)
            merged["substore_base_url"] = (
                merged.get("substore_base_url") or default_base
            )
            if isinstance(merged.get("sources"), str):
                merged["sources"] = [
                    s.strip() for s in merged["sources"].split(",") if s.strip()
                ]
            jobs.append(merged)
    else:
        if not args.source or not args.target:
            raise ValueError(
                "单任务模式必须指定 --source 与 --target（或使用 --config）。"
            )
        jobs.append(
            {
                "substore_base_url": args.base_url,
                "sources": [s.strip() for s in args.source.split(",") if s.strip()],
                "target": args.target,
                "filter": args.filter,
                "exclude": args.exclude,
                "parallel": args.parallel,
                "rounds": args.rounds,
                "timeout": args.timeout,
                "max_loss": args.max_loss,
                "max_ms": args.max_ms,
                "min_nodes": args.min_nodes,
                "check_google": args.check_google,
                "check_openai": args.check_openai,
                "check_youtube_gfe": args.check_youtube_gfe,
            }
        )

    for job in jobs:
        if not job.get("substore_base_url"):
            raise ValueError(
                "缺少 Sub-Store 地址：请传 --base-url 或设置环境变量 SUBSTORE_BASE_URL。"
            )
    return jobs


def run_once(
    args: argparse.Namespace, mihomo_bin: str, curl_bin: str
) -> bool:
    jobs = load_jobs(args)
    all_ok = True
    for job in jobs:
        try:
            ok = run_job(job, mihomo_bin, curl_bin, dry_run=args.dry_run)
            if not ok:
                all_ok = False
        except Exception as e:
            print(f"[错误] 任务 {job.get('target')} 执行异常: {e}", file=sys.stderr)
            all_ok = False
    return all_ok


def main() -> int:
    args = parse_args()
    mihomo_bin = find_mihomo(args.mihomo)
    curl_bin = find_curl()
    print(f"[环境] mihomo={mihomo_bin} | curl={curl_bin}", flush=True)

    interval = max(0, int(args.interval_seconds))
    if interval == 0:
        try:
            ok = run_once(args, mihomo_bin, curl_bin)
        except ValueError as e:
            print(str(e), file=sys.stderr)
            return 2
        return 0 if ok else 1

    stop_event = threading.Event()

    def handle_signal(signum: int, _frame: Any) -> None:
        print(f"\n[信号] 收到信号 {signum}，准备优雅退出...", flush=True)
        stop_event.set()

    signal.signal(signal.SIGTERM, handle_signal)
    signal.signal(signal.SIGINT, handle_signal)

    print(f"[定时模式] 每 {interval} 秒执行一次（支持 SIGTERM 优雅退出）", flush=True)
    while not stop_event.is_set():
        ts = dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        print(f"\n========== 定时触发 {ts} ==========", flush=True)
        try:
            run_once(args, mihomo_bin, curl_bin)
        except Exception as e:
            print(f"[错误] 本轮执行失败: {e}", file=sys.stderr, flush=True)
        if stop_event.is_set():
            break
        next_at = (dt.datetime.now() + dt.timedelta(seconds=interval)).strftime(
            "%Y-%m-%d %H:%M:%S"
        )
        print(f"\n[休眠] 下次运行时间: {next_at}", flush=True)
        stop_event.wait(timeout=interval)

    print("[退出] 定时任务已停止。", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
