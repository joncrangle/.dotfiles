/* @refresh reload */
import "./index.css";
import iconMap from "./icon_map.json";

import { For, Show, createMemo, createSignal, onSettled } from "solid-js";
import { render } from "@solidjs/web";

import * as zebar from "zebar";

import {
  type GlazeWmOutput,
  type MediaOutput,
  type MemoryOutput,
  type CpuOutput,
  type DiskOutput,
  type BatteryOutput,
  type Disk,
} from "zebar";

type Workspace = GlazeWmOutput["currentWorkspaces"][0];

type Window = GlazeWmOutput & {
  focusedContainer: {
    title?: string;
    processName?: string;
  };
};

type IconMapEntry = {
  appNames: string[];
  iconName: string;
};

const BATTERY_THRESHOLDS = [
  { min: 90, icon: "nf nf-fa-battery_4" },
  { min: 70, icon: "nf nf-fa-battery_3" },
  { min: 40, icon: "nf nf-fa-battery_2" },
  { min: 20, icon: "nf nf-fa-battery_1" },
  { min: 0, icon: "nf nf-fa-battery_0" },
];

const VOLUME_THRESHOLDS = [
  { min: 100, icon: "nf nf-md-volume_high" },
  { min: 70, icon: "nf nf-md-volume_high" },
  { min: 40, icon: "nf nf-md-volume_medium" },
  { min: 20, icon: "nf nf-md-volume_low" },
  { min: 0, icon: "nf nf-md-volume_off" },
];

const HIGH_CPU_THRESHOLD = 85;

const providers = zebar.createProviderGroup({
  glazewm: { type: "glazewm" },
  date: { type: "date", formatting: "EEE d MMM t" },
  disk: { type: "disk" },
  audio: { type: "audio" },
  media: { type: "media" },
  cpu: { type: "cpu" },
  battery: { type: "battery" },
  memory: { type: "memory" },
});

// Utility functions

const parseTitle = (input: string): string => {
  const match = input.match(/\\([\w\d-]+\.exe)$/i);
  return match ? match[1] : input;
};

const getBatteryIcon = (chargePercent: number): string => {
  const threshold = BATTERY_THRESHOLDS.find((t) => chargePercent >= t.min);

  return threshold?.icon ?? BATTERY_THRESHOLDS[BATTERY_THRESHOLDS.length - 1].icon;
};

const getVolumeIcon = (volume: number): string => {
  const threshold = VOLUME_THRESHOLDS.find((t) => volume >= t.min);

  return threshold?.icon ?? VOLUME_THRESHOLDS[VOLUME_THRESHOLDS.length - 1].icon;
};

const normalizeAppName = (name: string): string =>
  name
    .toLowerCase()
    .replace(/\*/g, "")
    .replace(/\.exe$/, "");

const iconMapTyped = (iconMap as IconMapEntry[]).map((item) => ({
  ...item,
  normalizedNames: item.appNames.map(normalizeAppName),
}));

const getSpecialAppIcon = (title: string, exe: string): string | null => {
  const normalizedTitle = title.toLowerCase();

  switch (exe.toLowerCase()) {
    case "olk":
      return normalizedTitle.endsWith(" - outlook") ? ":microsoft_outlook:" : ":mail:";

    default:
      return null;
  }
};

const getAppIcon = (title: string, exe: string): string => {
  const specialIcon = getSpecialAppIcon(title, exe);

  if (specialIcon) return specialIcon;

  const normalizedTitle = title.toLowerCase();
  const normalizedExe = exe.toLowerCase();

  const exactMatch = iconMapTyped.find((item) =>
    item.normalizedNames.some((name) => normalizedExe === `${name}.exe`),
  );

  if (exactMatch) return exactMatch.iconName;

  const exeMatch = iconMapTyped.find((item) =>
    item.normalizedNames.some((name) => normalizedExe.includes(name)),
  );

  if (exeMatch) return exeMatch.iconName;

  const titleMatch = iconMapTyped.find((item) =>
    item.normalizedNames.some((name) => normalizedTitle.includes(name)),
  );

  return titleMatch?.iconName ?? ":default:";
};

const calculateDiskUsage = (disk: Disk): number => {
  if (!disk?.availableSpace?.iecValue || !disk?.totalSpace?.iecValue) {
    return 0;
  }

  return Math.round(100 - (disk.availableSpace.iecValue / disk.totalSpace.iecValue) * 100);
};

// Components

const WorkspaceButton = (props: { workspace: Workspace; glazewm: GlazeWmOutput }) => {
  const workspaceWindows = createMemo(() => {
    if (!props.glazewm?.allWindows || !props.workspace) {
      return [];
    }

    return props.glazewm.allWindows.filter((window) => window.parentId === props.workspace.id);
  });

  return (
    <button
      type="button"
      class={`workspace ${props.workspace.hasFocus ? "focused" : ""}`}
      onClick={() => props.glazewm.runCommand(`focus --workspace ${props.workspace.name}`)}
    >
      {props.workspace.name}

      <Show when={workspaceWindows().length > 0} fallback={<span>—</span>}>
        <For each={workspaceWindows()}>
          {(window) => (
            <span class="sketchy-icon">
              {getAppIcon(window.title || "", window.processName || "")}
            </span>
          )}
        </For>
      </Show>
    </button>
  );
};

const FocusedWindow = (props: { glazewm: Window }) => {
  const focusedContainer = () => props.glazewm.focusedContainer;

  const windowTitle = createMemo(() => {
    const title = focusedContainer()?.title;
    return title ? parseTitle(title) : "—";
  });

  return (
    <div class="focused-window">
      <span>{windowTitle()}</span>
    </div>
  );
};

const MediaInfo = (props: { media: MediaOutput }) => (
  <Show when={props.media?.currentSession}>
    <div class="media">
      <i class="nf nf-fa-music" />
      {props.media.currentSession.title} - {props.media.currentSession.artist}
    </div>
  </Show>
);

const TeamsStatus = () => {
  const [isConnected, setIsConnected] = createSignal(false);

  onSettled(() => {
    let websocket: WebSocket | undefined;
    let pingInterval: ReturnType<typeof setInterval> | undefined;
    let retryTimeout: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    const clearPingInterval = () => {
      if (pingInterval !== undefined) {
        clearInterval(pingInterval);
        pingInterval = undefined;
      }
    };

    const scheduleReconnect = () => {
      if (disposed || retryTimeout !== undefined) return;

      retryTimeout = setTimeout(() => {
        retryTimeout = undefined;
        connectWebSocket();
      }, 5000);
    };

    const connectWebSocket = () => {
      if (disposed) return;

      try {
        const socket = new WebSocket("ws://127.0.0.1:8765/ws");
        websocket = socket;

        socket.onopen = () => {
          if (disposed) {
            socket.close();
            return;
          }

          setIsConnected(true);
          clearPingInterval();

          pingInterval = setInterval(() => {
            if (socket.readyState === WebSocket.OPEN) {
              socket.send(
                JSON.stringify({
                  type: "ping",
                  timestamp: new Date().toISOString(),
                }),
              );
            }
          }, 25_000);
        };

        socket.onclose = () => {
          if (websocket !== socket) return;

          setIsConnected(false);
          clearPingInterval();
          scheduleReconnect();
        };

        socket.onerror = () => {
          setIsConnected(false);
        };
      } catch {
        setIsConnected(false);
        scheduleReconnect();
      }
    };

    connectWebSocket();

    return () => {
      disposed = true;

      if (retryTimeout !== undefined) {
        clearTimeout(retryTimeout);
      }

      clearPingInterval();

      if (websocket) {
        websocket.onclose = null;
        websocket.close();
      }
    };
  });

  return (
    <div class={isConnected() ? "teams-status connected" : "teams-status disconnected"}>
      <span class="sketchy-icon">:microsoft_teams:</span>
    </div>
  );
};

const SystemStats = (props: {
  memory: MemoryOutput;
  cpu: CpuOutput;
  disk: DiskOutput;
  battery: BatteryOutput;
}) => {
  const diskUsage = createMemo(() =>
    props.disk?.disks?.[0] ? calculateDiskUsage(props.disk.disks[0]) : 0,
  );

  return (
    <div class="stats">
      <Show when={props.memory}>
        <div class="memory">
          <i class="nf nf-fae-chip" />
          {Math.round(props.memory.usage)}%
        </div>
      </Show>

      <Show when={props.cpu}>
        <div class="cpu">
          <span class={props.cpu.usage > HIGH_CPU_THRESHOLD ? "high-usage" : ""}>
            <i class="nf nf-oct-cpu" />
            {Math.round(props.cpu.usage)}%
          </span>
        </div>
      </Show>

      <Show when={props.disk}>
        <div class="disk">
          <i class="nf nf-fa-hdd_o" />
          {diskUsage()}%
        </div>
      </Show>

      <Show when={props.battery}>
        <div class="battery">
          <Show when={props.battery.isCharging}>
            <i class="nf nf-md-power_plug charging-icon" />
          </Show>
          <i class={getBatteryIcon(props.battery.chargePercent)} />
          {Math.round(props.battery.chargePercent)}%
        </div>
      </Show>
    </div>
  );
};

// App

function App() {
  const [output, setOutput] = createSignal(providers.outputMap);

  providers.onOutput((newOutput) => {
    setOutput(newOutput);
  });

  return (
    <div class="app">
      <div class="left">
        <i class="logo nf nf-fa-windows" />

        <Show when={output().glazewm}>
          <Show
            when={output().glazewm.tilingDirection === "horizontal"}
            fallback={<i class="logo nf nf-fa-arrows_v" />}
          >
            <i class="logo nf nf-fa-arrows_h" />
          </Show>

          <div class="workspaces">
            <For each={output().glazewm.currentWorkspaces}>
              {(workspace) => <WorkspaceButton workspace={workspace} glazewm={output().glazewm} />}
            </For>
          </div>

          <FocusedWindow glazewm={output().glazewm} />
        </Show>
      </div>

      <div class="center">
        <div class="date">{output().date?.formatted}</div>
        <TeamsStatus />
      </div>

      <div class="right">
        <div class="media-container">
          <Show when={output().media}>
            <MediaInfo media={output().media} />
          </Show>

          <Show when={output().audio?.defaultPlaybackDevice}>
            <i class={getVolumeIcon(output().audio.defaultPlaybackDevice.volume)} />
          </Show>
        </div>

        <SystemStats
          memory={output().memory}
          cpu={output().cpu}
          disk={output().disk}
          battery={output().battery}
        />
      </div>
    </div>
  );
}

render(() => <App />, document.getElementById("root")!);
