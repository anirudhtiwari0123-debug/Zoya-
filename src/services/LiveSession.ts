import type { LanguagePreference, PersonalityTone, UserRole } from "../types/zoya";

export interface LiveSessionInitConfig {
  userRole: UserRole;
  displayName: string;
  nickname?: string;
  preferredLanguage: LanguagePreference;
  voiceName: string;
  personalityTone: PersonalityTone;
  memoryPaused?: boolean;
  memories: Array<{ id?: string; category: string; content: string }>;
  projects?: Array<{
    name: string;
    status: string;
    progress: number;
    currentStage?: string;
    nextStep?: string;
  }>;
  recentSummary?: string;
  continuedContext?: string;
  reminders: Array<{ title: string; whenText?: string; type?: string }>;
  knownFaces?: Array<{ name: string; relationship: string; isOwner?: boolean; notes?: string }>;
  currentlyVisibleFaces?: Array<{
    status: "matched" | "uncertain" | "unknown";
    name?: string;
    isOwner?: boolean;
    confidence?: number;
  }>;
  knownVoices?: Array<{ name: string; relationship: string; isOwner?: boolean; notes?: string }>;
  currentlyDetectedSpeaker?: {
    status: "matched" | "uncertain" | "unknown" | "owner_mismatch" | "unclear";
    name?: string;
    isOwner?: boolean;
    similarity?: number;
    messageHi?: string;
  };
  combinedIdentitySummary?: string;
}

export interface LiveServerEvent {
  type:
    | "ready"
    | "audio"
    | "inputTranscript"
    | "outputTranscript"
    | "interrupted"
    | "turnComplete"
    | "thinking"
    | "toolActivity"
    | "openWebsite"
    | "musicResults"
    | "clientToolCall"
    | "error"
    | "closed";
  [key: string]: unknown;
}

export interface LiveSessionHandlers {
  onEvent: (event: LiveServerEvent) => void;
  onSocketClose: (unexpected: boolean) => void;
}

export class LiveSession {
  private ws: WebSocket | null = null;
  private manualClose = false;
  private connected = false;

  connect(
    initConfig: LiveSessionInitConfig,
    handlers: LiveSessionHandlers,
    authToken?: string | null,
  ): Promise<void> {
    this.manualClose = false;
    this.close();
    this.manualClose = false;

    return new Promise((resolve, reject) => {
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/live`;
      const socket = new WebSocket(wsUrl);
      this.ws = socket;

      let settled = false;

      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.close();
          reject(new Error("Connection to Zoya timed out. Please try again."));
        }
      }, 15000);

      socket.onopen = () => {
        socket.send(
          JSON.stringify({
            type: "init",
            authToken: authToken || undefined,
            sessionConfig: initConfig,
          }),
        );
      };

      socket.onmessage = (evt) => {
        let data: LiveServerEvent;
        try {
          data = JSON.parse(String(evt.data)) as LiveServerEvent;
        } catch {
          return;
        }

        if (data.type === "ready" && !settled) {
          settled = true;
          this.connected = true;
          window.clearTimeout(timeout);
          resolve();
        }

        if (data.type === "error" && !settled) {
          settled = true;
          window.clearTimeout(timeout);
          const msg = typeof data.message === "string" ? data.message : "Unable to connect to Gemini Live.";
          reject(new Error(msg));
        }

        handlers.onEvent(data);
      };

      socket.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timeout);
          reject(new Error("WebSocket connection error. Please check your network."));
        }
      };

      socket.onclose = () => {
        const wasUnexpected = !this.manualClose;
        this.connected = false;
        this.ws = null;
        window.clearTimeout(timeout);
        if (!settled) {
          settled = true;
          reject(new Error("Connection closed before Zoya was ready."));
        }
        handlers.onSocketClose(wasUnexpected);
      };
    });
  }

  sendAudio(pcm16Base64: string) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.connected) {
      this.ws.send(JSON.stringify({ type: "audio", data: pcm16Base64 }));
    }
  }

  sendVideoFrame(jpegBase64: string) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.connected) {
      this.ws.send(JSON.stringify({ type: "video", data: jpegBase64 }));
    }
  }

  sendToolResponse(id: string, name: string, response: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "toolResponse", id, name, response }));
    }
  }

  updateContext(config: LiveSessionInitConfig) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.connected) {
      this.ws.send(JSON.stringify({ type: "updateContext", sessionConfig: config }));
    }
  }

  isConnected(): boolean {
    return this.connected && this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  close() {
    this.manualClose = true;
    this.connected = false;
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: "close" }));
        }
        this.ws.close();
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
  }
}
