import type { MotionGraphicsEngine } from "../engine/MotionGraphicsEngine";
import { checkPlan, excerpt, notes, sourceAt } from "../narration/sync";
import type { SyncPlan } from "../narration/sync";
import "./narration.css";

interface Recording {
  id: string;
  plan: SyncPlan;
  hasMaster: boolean;
}

function download(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

export function mountNarration(
  root: HTMLElement,
  engine: MotionGraphicsEngine,
  episode: string,
) {
  const settings = root.querySelector<HTMLElement>(".settings")!;
  const timeline = root.querySelector<HTMLElement>(".timeline")!;
  const transport = settings.querySelector<HTMLElement>(".panel")!;
  const panel = document.createElement("section");
  panel.className = "panel narration";
  panel.innerHTML = `
    <h2>Narration sync</h2>
    <form>
      <label class="field">Voiceover<input name="audio" type="file" accept="audio/*" required /></label>
      <details><summary>Use existing timestamps</summary>
        <label class="field">ElevenLabs or saved timing JSON<input name="timing" type="file" accept=".json,application/json" /></label>
      </details>
      <button class="primary" type="submit">Analyze narration</button>
    </form>
    <p class="narration-status" role="status">Transcribe locally and match speech to this episode.</p>
    <div class="narration-result" hidden>
      <label class="toggle"><input type="checkbox" checked /> Follow narration</label>
      <div class="cue-heading"><h3>Key moments</h3><span>Start (s)</span></div>
      <div class="cue-list"></div>
      <p class="timing-validation" role="status"></p>
      <div class="sync-downloads"><button data-notes>Save notes</button><button data-map>Save timing</button></div>
      <button class="primary" data-export>Export synced MP4</button>
      <p class="export-status" role="status"></p>
    </div>`;
  settings.prepend(panel);
  const player = document.createElement("div");
  player.className = "narration-player";
  player.hidden = true;
  player.innerHTML =
    '<strong>Voiceover timeline</strong><audio controls preload="auto"></audio>';
  timeline.after(player);
  const audio = player.querySelector("audio")!;
  const form = panel.querySelector("form")!;
  const follow = panel.querySelector<HTMLInputElement>(
    'input[type="checkbox"]',
  )!;
  const result = panel.querySelector<HTMLElement>(".narration-result")!;
  const status = panel.querySelector<HTMLElement>(".narration-status")!;
  const exportStatus = panel.querySelector<HTMLElement>(".export-status")!;
  const validation = panel.querySelector<HTMLElement>(".timing-validation")!;
  const list = panel.querySelector<HTMLElement>(".cue-list")!;
  const exportButton = panel.querySelector<HTMLButtonElement>("[data-export]")!;
  const saveNotes = panel.querySelector<HTMLButtonElement>("[data-notes]")!;
  const saveMap = panel.querySelector<HTMLButtonElement>("[data-map]")!;
  const abort = new AbortController();
  let recording: Recording | undefined;
  let plan: SyncPlan | undefined;
  let valid = false;
  let busy = false;
  let drawing = false;
  let tick = 0;
  let lastCue = -1;
  let url = "";

  async function request(action: string, body: BodyInit) {
    const response = await fetch(
      "/api/narration/" + action + "?episode=" + encodeURIComponent(episode),
      {
        method: "POST",
        headers: { "X-Studio-Narration": "1" },
        body,
        signal: abort.signal,
      },
    );
    if (!response.ok) throw new Error(await response.text());
    return response;
  }

  function sync() {
    cancelAnimationFrame(tick);
    if (!plan || !follow.checked || !valid || abort.signal.aborted) return;
    const frame = sourceAt(plan, audio.currentTime);
    if (!drawing && engine.isReady() && frame !== engine.getCurrentFrame()) {
      drawing = true;
      void engine
        .seek(frame)
        .catch((error) => {
          follow.checked = false;
          switchClock();
          status.textContent = String(error);
        })
        .finally(() => {
          drawing = false;
          if (audio.paused) sync();
        });
    }
    let current = 0;
    while (
      current + 1 < plan.cues.length &&
      plan.cues[current + 1]!.at <= audio.currentTime * plan.fps + 1e-6
    )
      current++;
    if (current !== lastCue) {
      list.children[lastCue]?.removeAttribute("aria-current");
      const row = list.children[current] as HTMLElement;
      row.setAttribute("aria-current", "true");
      if (!audio.paused && !list.matches(":focus-within"))
        list.scrollTop = Math.max(0, row.offsetTop - list.clientHeight / 3);
      lastCue = current;
    }
    if (!audio.paused) tick = requestAnimationFrame(sync);
  }

  function switchClock() {
    audio.pause();
    engine.pause();
    const linked = !!plan && follow.checked;
    player.hidden = !linked;
    transport.hidden = linked;
    timeline.hidden = linked;
    if (linked) sync();
  }

  function updateButtons() {
    for (const input of form.querySelectorAll("input,button"))
      (input as HTMLInputElement).disabled = busy;
    for (const input of list.querySelectorAll("input"))
      input.readOnly = busy || input.dataset.index === "0";
    exportButton.disabled = busy || !valid || !recording?.hasMaster;
    saveNotes.disabled = saveMap.disabled = !valid || busy;
  }

  function readTimes() {
    if (!recording || !plan) return;
    const fps = plan.fps;
    const inputs = [...list.querySelectorAll("input")];
    plan.cues = recording.plan.cues.map((cue, i) => {
      const at = Math.round(inputs[i]!.valueAsNumber * fps);
      return at === cue.at ? { ...cue } : { ...cue, at, status: "manual" };
    });
    try {
      checkPlan(plan);
      valid = true;
      const uncertain = plan.cues.filter((cue) =>
        ["review", "estimated"].includes(cue.status),
      ).length;
      validation.textContent = uncertain
        ? (uncertain === 1
            ? "1 timing needs review."
            : uncertain + " timings need review.") +
          " Adjust start times in seconds."
        : "Times snap to the nearest video frame.";
      plan.cues.forEach((cue, i) => {
        const row = list.children[i]!;
        row.querySelector("small")!.textContent =
          cue.status +
          (cue.extraSpeech ? " · extra speech" : "") +
          " · source frame " +
          cue.source;
        row.querySelector("p")!.textContent = excerpt(plan!, i);
        row.setAttribute("data-confidence", cue.status);
      });
    } catch (error) {
      valid = false;
      audio.pause();
      validation.textContent = String(error);
    }
    exportStatus.textContent = recording.hasMaster
      ? ""
      : "Render this episode’s silent production MP4 to enable export.";
    updateButtons();
    sync();
  }

  function showCues() {
    list.replaceChildren();
    lastCue = -1;
    for (const [i, cue] of plan!.cues.entries()) {
      const row = document.createElement("div");
      row.className = "sync-cue";
      const jump = document.createElement("button");
      jump.textContent = cue.label;
      jump.title = "Jump to " + cue.label;
      jump.onclick = () => {
        if (!valid) return;
        follow.checked = true;
        switchClock();
        audio.currentTime = plan!.cues[i]!.at / plan!.fps;
        sync();
      };
      const time = document.createElement("input");
      time.type = "number";
      time.step = "0.001";
      time.min = "0";
      time.dataset.index = String(i);
      time.value = (cue.at / plan!.fps).toFixed(3);
      time.setAttribute("aria-label", cue.label + " start in seconds");
      time.oninput = readTimes;
      time.onchange = () => {
        if (valid) time.value = (plan!.cues[i]!.at / plan!.fps).toFixed(3);
      };
      row.append(
        jump,
        time,
        document.createElement("small"),
        document.createElement("p"),
      );
      list.append(row);
    }
    readTimes();
  }

  form.onsubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(form);
    const file = data.get("audio") as File;
    const timing = data.get("timing") as File;
    if (!timing?.size) data.delete("timing");
    busy = true;
    audio.pause();
    updateButtons();
    status.textContent = timing?.size
      ? "Matching supplied timestamps…"
      : "Transcribing locally and matching key moments…";
    try {
      recording = (await (await request("analyze", data)).json()) as Recording;
      plan = structuredClone(recording.plan);
      URL.revokeObjectURL(url);
      url = URL.createObjectURL(file);
      audio.src = url;
      result.hidden = false;
      follow.checked = true;
      status.textContent =
        file.name +
        " · " +
        (plan.frames / plan.fps).toFixed(2) +
        " s · " +
        plan.method;
      showCues();
      switchClock();
    } catch (error) {
      status.textContent =
        String(error) +
        (recording ? " The previous recording is still active." : "");
    } finally {
      busy = false;
      updateButtons();
    }
  };
  follow.onchange = switchClock;
  for (const event of [
    "play",
    "pause",
    "seeked",
    "timeupdate",
    "ended",
    "loadedmetadata",
  ])
    audio.addEventListener(event, sync, { signal: abort.signal });
  saveNotes.onclick = () =>
    download(
      new Blob([notes(plan!)], { type: "text/markdown" }),
      episode + "-notes.md",
    );
  saveMap.onclick = () =>
    download(
      new Blob([JSON.stringify(plan, null, 2)], { type: "application/json" }),
      episode + "-timing.json",
    );
  exportButton.onclick = async () => {
    if (!recording || !plan || !valid || busy) return;
    busy = true;
    updateButtons();
    exportStatus.textContent = "Retiming the video and verifying the MP4…";
    try {
      const response = await request(
        "export",
        JSON.stringify({
          id: recording.id,
          times: plan.cues.map((cue) => cue.at),
        }),
      );
      download(await response.blob(), episode + "-synced.mp4");
      exportStatus.textContent =
        "Verified MP4 downloaded. A copy and timing notes are in output/" +
        episode +
        "/sync/" +
        recording.id +
        ".";
    } catch (error) {
      exportStatus.textContent = String(error);
    } finally {
      busy = false;
      updateButtons();
    }
  };
  return () => {
    abort.abort();
    cancelAnimationFrame(tick);
    audio.pause();
    URL.revokeObjectURL(url);
    panel.remove();
    player.remove();
    timeline.hidden = transport.hidden = false;
  };
}
