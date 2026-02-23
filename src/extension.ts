import * as vscode from "vscode";

export type TimerState = "idle" | "running" | "paused" | "finished";

export class CountdownTimer {
  private totalSeconds: number;
  private remainingSeconds: number;
  private state: TimerState = "idle";
  private intervalHandle: NodeJS.Timeout | undefined;
  private statusBarItem: vscode.StatusBarItem;

  constructor(initialMinutes: number = 5) {
    this.totalSeconds = initialMinutes * 60;
    this.remainingSeconds = this.totalSeconds;

    this.statusBarItem = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      100,
    );
    this.statusBarItem.command = "timer.showMenu";
    this.statusBarItem.show();
    this.updateDisplay();
  }

  // ── Accessors for testing ─────────────────────────────────────────────────

  getState(): TimerState {
    return this.state;
  }

  getRemainingSeconds(): number {
    return this.remainingSeconds;
  }

  getTotalSeconds(): number {
    return this.totalSeconds;
  }

  /** Exposed for unit tests so we don't have to wait for real setInterval ticks. */
  tickOnce(): void {
    this.tick();
  }

  // ── Formatting ────────────────────────────────────────────────────────────

  formatTime(seconds: number): string {
    const m = Math.floor(seconds / 60)
      .toString()
      .padStart(2, "0");
    const s = (seconds % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }

  // ── Display ───────────────────────────────────────────────────────────────

  private updateDisplay(): void {
    const time = this.formatTime(this.remainingSeconds);

    if (this.state === "finished") {
      this.statusBarItem.text = `$(bell) Timer done!`;
      this.statusBarItem.backgroundColor = new vscode.ThemeColor(
        "statusBarItem.errorBackground",
      );
      this.statusBarItem.tooltip = "Timer finished — click to set a new timer";
    } else if (this.state === "running") {
      const lowTime = this.remainingSeconds <= 60;
      this.statusBarItem.text = `$(clock) ${time}`;
      this.statusBarItem.backgroundColor = lowTime
        ? new vscode.ThemeColor("statusBarItem.warningBackground")
        : undefined;
      this.statusBarItem.tooltip = "Click to pause / change timer";
    } else if (this.state === "paused") {
      this.statusBarItem.text = `$(debug-pause) ${time}`;
      this.statusBarItem.backgroundColor = undefined;
      this.statusBarItem.tooltip =
        "Timer paused — click to resume / change timer";
    } else {
      // idle
      this.statusBarItem.text = `$(clock) ${time}`;
      this.statusBarItem.backgroundColor = undefined;
      this.statusBarItem.tooltip = "Click to start / change timer";
    }
  }

  getStatusBarText(): string {
    return this.statusBarItem.text;
  }

  // ── Controls ──────────────────────────────────────────────────────────────

  start(): void {
    if (this.state === "finished") {
      this.reset();
    }
    if (this.state === "running") {
      return;
    }
    if (this.remainingSeconds <= 0) {
      return;
    }
    this.state = "running";
    this.intervalHandle = setInterval(() => this.tick(), 1000);
    this.updateDisplay();
  }

  pause(): void {
    if (this.state !== "running") {
      return;
    }
    this.state = "paused";
    clearInterval(this.intervalHandle);
    this.intervalHandle = undefined;
    this.updateDisplay();
  }

  toggleStartPause(): void {
    if (this.state === "running") {
      this.pause();
    } else {
      this.start();
    }
  }

  reset(): void {
    clearInterval(this.intervalHandle);
    this.intervalHandle = undefined;
    this.remainingSeconds = this.totalSeconds;
    this.state = "idle";
    this.updateDisplay();
  }

  setDuration(minutes: number): void {
    clearInterval(this.intervalHandle);
    this.intervalHandle = undefined;
    this.totalSeconds = minutes * 60;
    this.remainingSeconds = this.totalSeconds;
    this.state = "idle";
    this.updateDisplay();
  }

  private tick(): void {
    this.remainingSeconds -= 1;
    if (this.remainingSeconds <= 0) {
      this.remainingSeconds = 0;
      this.state = "finished";
      clearInterval(this.intervalHandle);
      this.intervalHandle = undefined;
      this.updateDisplay();
      vscode.window.showInformationMessage("⏰ Timer finished!", "Dismiss");
    } else {
      this.updateDisplay();
    }
  }

  dispose(): void {
    clearInterval(this.intervalHandle);
    this.statusBarItem.dispose();
  }
}

// ── Module-level timer instance ───────────────────────────────────────────────

let timer: CountdownTimer | undefined;

/** Exposed so tests can inspect the active timer instance. */
export function getTimer(): CountdownTimer | undefined {
  return timer;
}

// ── Menu / input helpers ──────────────────────────────────────────────────────

async function showTimerMenu(context: vscode.ExtensionContext): Promise<void> {
  if (!timer) {
    return;
  }

  const state = timer.getState();

  type MenuItem = {
    label: string;
    description?: string;
    action: () => void | Promise<void>;
  };

  const items: MenuItem[] = [];

  if (state === "running") {
    items.push({ label: "$(debug-pause) Pause", action: () => timer!.pause() });
  } else if (state === "paused" || state === "idle") {
    items.push({
      label: "$(play) Start / Resume",
      action: () => timer!.start(),
    });
  } else if (state === "finished") {
    items.push({
      label: "$(play) Restart",
      action: () => {
        timer!.reset();
        timer!.start();
      },
    });
  }

  items.push({ label: "$(debug-restart) Reset", action: () => timer!.reset() });
  items.push({ label: "$(list-flat) ─── Set duration ───", action: () => {} });
  items.push({
    label: "$(watch)  5 minutes",
    action: () => timer!.setDuration(5),
  });
  items.push({
    label: "$(watch) 10 minutes",
    action: () => timer!.setDuration(10),
  });
  items.push({
    label: "$(watch) 15 minutes",
    action: () => timer!.setDuration(15),
  });
  items.push({
    label: "$(watch) 30 minutes",
    action: () => timer!.setDuration(30),
  });
  items.push({
    label: "$(edit) Custom time...",
    action: () => setCustomTime(),
  });

  const selected = await vscode.window.showQuickPick(
    items.map((i) => ({
      label: i.label,
      description: i.description,
      _action: i.action,
    })),
    { placeHolder: "Countdown Timer" },
  );

  if (selected) {
    await selected._action();
  }
}

async function setCustomTime(): Promise<void> {
  const input = await vscode.window.showInputBox({
    prompt: "Enter duration in minutes",
    placeHolder: "e.g. 25",
    validateInput: (value) => {
      const n = parseFloat(value);
      if (isNaN(n) || n <= 0) {
        return "Please enter a positive number";
      }
      if (n > 480) {
        return "Maximum duration is 480 minutes (8 hours)";
      }
      return null;
    },
  });

  if (input !== undefined) {
    const minutes = parseFloat(input);
    timer!.setDuration(minutes);
  }
}

// ── Extension lifecycle ───────────────────────────────────────────────────────

export function activate(context: vscode.ExtensionContext): void {
  timer = new CountdownTimer();

  const commands: [string, () => void | Promise<void>][] = [
    ["timer.start", () => timer!.start()],
    ["timer.pause", () => timer!.pause()],
    ["timer.reset", () => timer!.reset()],
    ["timer.set5", () => timer!.setDuration(5)],
    ["timer.set10", () => timer!.setDuration(10)],
    ["timer.set15", () => timer!.setDuration(15)],
    ["timer.set30", () => timer!.setDuration(30)],
    ["timer.setCustom", () => setCustomTime()],
    ["timer.showMenu", () => showTimerMenu(context)],
  ];

  for (const [id, handler] of commands) {
    context.subscriptions.push(vscode.commands.registerCommand(id, handler));
  }

  context.subscriptions.push({ dispose: () => timer?.dispose() });
}

export function deactivate(): void {
  timer?.dispose();
}
