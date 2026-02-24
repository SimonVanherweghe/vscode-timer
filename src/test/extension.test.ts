import * as assert from "assert";
import * as vscode from "vscode";
import { CountdownTimer, getTimer } from "../extension";

// ─────────────────────────────────────────────────────────────────────────────
// Helper: build a fresh timer and clean it up after each test
// ─────────────────────────────────────────────────────────────────────────────

function makeTimer(minutes = 1): CountdownTimer {
  return new CountdownTimer(minutes);
}

// ─────────────────────────────────────────────────────────────────────────────
// Suite 1 – CountdownTimer unit tests (no real interval waits)
// ─────────────────────────────────────────────────────────────────────────────

suite("CountdownTimer – state machine", () => {
  let t: CountdownTimer;

  setup(() => {
    t = makeTimer(5);
  });

  teardown(() => {
    t.dispose();
  });

  test("initial state is idle", () => {
    assert.strictEqual(t.getState(), "idle");
  });

  test("initial remaining equals total (5 min)", () => {
    assert.strictEqual(t.getRemainingSeconds(), 5 * 60);
    assert.strictEqual(t.getTotalSeconds(), 5 * 60);
  });

  test("start() transitions to running", () => {
    t.start();
    assert.strictEqual(t.getState(), "running");
  });

  test("pause() transitions running → paused", () => {
    t.start();
    t.pause();
    assert.strictEqual(t.getState(), "paused");
  });

  test("start() from paused resumes running", () => {
    t.start();
    t.pause();
    t.start();
    assert.strictEqual(t.getState(), "running");
  });

  test("reset() from running returns to idle with full time", () => {
    t.start();
    t.tickOnce(); // advance by 1 s
    t.reset();
    assert.strictEqual(t.getState(), "idle");
    assert.strictEqual(t.getRemainingSeconds(), 5 * 60);
  });

  test("reset() from paused returns to idle", () => {
    t.start();
    t.pause();
    t.reset();
    assert.strictEqual(t.getState(), "idle");
  });

  test("calling start() while already running is a no-op", () => {
    t.start();
    const before = t.getRemainingSeconds();
    t.start(); // second call
    assert.strictEqual(t.getState(), "running");
    assert.strictEqual(t.getRemainingSeconds(), before);
  });

  test("calling pause() while idle is a no-op", () => {
    t.pause();
    assert.strictEqual(t.getState(), "idle");
  });

  test("tickOnce() decrements remaining seconds", () => {
    t.start();
    t.tickOnce();
    assert.strictEqual(t.getRemainingSeconds(), 5 * 60 - 1);
  });

  test("timer reaches finished after ticking all seconds", () => {
    const tiny = makeTimer(1 / 60); // 1 second timer
    tiny.start();
    tiny.tickOnce(); // 1 s → 0 s
    assert.strictEqual(tiny.getState(), "finished");
    assert.strictEqual(tiny.getRemainingSeconds(), 0);
    tiny.dispose();
  });

  test("start() after finished auto-resets and restarts", () => {
    const tiny = makeTimer(1 / 60);
    tiny.start();
    tiny.tickOnce(); // → finished
    assert.strictEqual(tiny.getState(), "finished");
    tiny.start(); // should reset then start
    assert.strictEqual(tiny.getState(), "running");
    tiny.dispose();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Suite 2 – setDuration
// ─────────────────────────────────────────────────────────────────────────────

suite("CountdownTimer – setDuration", () => {
  let t: CountdownTimer;

  setup(() => {
    t = makeTimer(5);
  });
  teardown(() => {
    t.dispose();
  });

  test("setDuration updates total and remaining", () => {
    t.setDuration(10);
    assert.strictEqual(t.getTotalSeconds(), 10 * 60);
    assert.strictEqual(t.getRemainingSeconds(), 10 * 60);
  });

  test("setDuration starts the timer immediately", () => {
    t.setDuration(15);
    assert.strictEqual(t.getState(), "running");
  });

  test("setDuration accepts fractional minutes", () => {
    t.setDuration(0.5); // 30 seconds
    assert.strictEqual(t.getTotalSeconds(), 30);
    assert.strictEqual(t.getRemainingSeconds(), 30);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Suite 3 – formatTime
// ─────────────────────────────────────────────────────────────────────────────

suite("CountdownTimer – formatTime", () => {
  let t: CountdownTimer;

  setup(() => {
    t = makeTimer(1);
  });
  teardown(() => {
    t.dispose();
  });

  test("formats 0 seconds as 00:00", () => {
    assert.strictEqual(t.formatTime(0), "00:00");
  });

  test("formats 5 minutes as 05:00", () => {
    assert.strictEqual(t.formatTime(5 * 60), "05:00");
  });

  test("formats 1 minute 30 seconds as 01:30", () => {
    assert.strictEqual(t.formatTime(90), "01:30");
  });

  test("formats 59 seconds as 00:59", () => {
    assert.strictEqual(t.formatTime(59), "00:59");
  });

  test("formats 10 minutes as 10:00", () => {
    assert.strictEqual(t.formatTime(600), "10:00");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Suite 4 – Status bar text
// ─────────────────────────────────────────────────────────────────────────────

suite("CountdownTimer – status bar display", () => {
  let t: CountdownTimer;

  setup(() => {
    t = makeTimer(5);
  });
  teardown(() => {
    t.dispose();
  });

  test("idle shows clock icon and time", () => {
    assert.ok(t.getStatusBarText().includes("$(clock)"));
    assert.ok(t.getStatusBarText().includes("05:00"));
  });

  test("running shows clock icon", () => {
    t.start();
    assert.ok(t.getStatusBarText().includes("$(clock)"));
  });

  test("paused shows pause icon", () => {
    t.start();
    t.pause();
    assert.ok(t.getStatusBarText().includes("$(debug-pause)"));
  });

  test("finished shows bell icon", () => {
    const tiny = makeTimer(1 / 60); // 1 second
    tiny.start();
    tiny.tickOnce();
    assert.ok(tiny.getStatusBarText().includes("$(bell)"));
    tiny.dispose();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Suite 5 – Integration: extension activation & commands
// ─────────────────────────────────────────────────────────────────────────────

suite("Extension integration", () => {
  suiteSetup(async () => {
    // Ensure the extension is activated before running integration tests.
    const ext = vscode.extensions.getExtension(
      "undefined_publisher.vscode-timer",
    );
    if (ext && !ext.isActive) {
      await ext.activate();
    }
  });

  test("extension activates and creates a timer", () => {
    // getTimer() returns the module-level instance created by activate().
    const t = getTimer();
    assert.ok(t, "timer instance should exist after activation");
  });

  test("all expected commands are registered", async () => {
    const all = await vscode.commands.getCommands(true);
    const timerCmds = [
      "timer.start",
      "timer.pause",
      "timer.reset",
      "timer.set5",
      "timer.set10",
      "timer.set15",
      "timer.set30",
      "timer.setCustom",
      "timer.showMenu",
    ];
    for (const cmd of timerCmds) {
      assert.ok(all.includes(cmd), `command "${cmd}" should be registered`);
    }
  });

  test("timer.set5 sets duration to 5 minutes and starts immediately", async () => {
    await vscode.commands.executeCommand("timer.set5");
    const t = getTimer()!;
    assert.strictEqual(t.getTotalSeconds(), 5 * 60);
    assert.strictEqual(t.getState(), "running");
    await vscode.commands.executeCommand("timer.reset");
  });

  test("timer.set10 sets duration to 10 minutes and starts immediately", async () => {
    await vscode.commands.executeCommand("timer.set10");
    const t = getTimer()!;
    assert.strictEqual(t.getTotalSeconds(), 10 * 60);
    assert.strictEqual(t.getState(), "running");
    await vscode.commands.executeCommand("timer.reset");
  });

  test("timer.set15 sets duration to 15 minutes and starts immediately", async () => {
    await vscode.commands.executeCommand("timer.set15");
    const t = getTimer()!;
    assert.strictEqual(t.getTotalSeconds(), 15 * 60);
    assert.strictEqual(t.getState(), "running");
    await vscode.commands.executeCommand("timer.reset");
  });

  test("timer.set30 sets duration to 30 minutes and starts immediately", async () => {
    await vscode.commands.executeCommand("timer.set30");
    const t = getTimer()!;
    assert.strictEqual(t.getTotalSeconds(), 30 * 60);
    assert.strictEqual(t.getState(), "running");
    await vscode.commands.executeCommand("timer.reset");
  });

  test("timer.start transitions a reset timer back to running", async () => {
    await vscode.commands.executeCommand("timer.set5");
    await vscode.commands.executeCommand("timer.reset");
    await vscode.commands.executeCommand("timer.start");
    const t = getTimer()!;
    assert.strictEqual(t.getState(), "running");
    await vscode.commands.executeCommand("timer.reset");
  });

  test("timer.pause transitions running timer to paused", async () => {
    await vscode.commands.executeCommand("timer.set5");
    await vscode.commands.executeCommand("timer.start");
    await vscode.commands.executeCommand("timer.pause");
    const t = getTimer()!;
    assert.strictEqual(t.getState(), "paused");
    await vscode.commands.executeCommand("timer.reset");
  });

  test("timer.reset returns timer to idle with full duration", async () => {
    await vscode.commands.executeCommand("timer.set5");
    await vscode.commands.executeCommand("timer.start");
    await vscode.commands.executeCommand("timer.reset");
    const t = getTimer()!;
    assert.strictEqual(t.getState(), "idle");
    assert.strictEqual(t.getRemainingSeconds(), 5 * 60);
  });
});
