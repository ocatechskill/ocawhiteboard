import { useCallback, useRef, useState } from "react";
import { AI_PROVIDERS, getModelsForProvider, getProviderPreset } from "../desktop/ai";
import { AUTOSAVE_OPTIONS, type Settings } from "../desktop/settings";
import type { ThemeChoice } from "../desktop/menu";
import { useFocusTrap } from "./useFocusTrap";

type Props = {
  settings: Settings;
  onChange: (next: Settings) => void;
  onClose: () => void;
};

const THEME_OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export function SettingsPanel({ settings, onChange, onClose }: Props) {
  const [testStatus, setTestStatus] = useState<"idle" | "testing" | "ok" | "fail">("idle");
  const [testMessage, setTestMessage] = useState<string | null>(null);
  const [customModelVisible, setCustomModelOpen] = useState(false);
  const [customModelValue, setCustomModelValue] = useState("");
  const sectionRef = useRef<HTMLElement>(null);
  useFocusTrap(sectionRef);

  const preset = getProviderPreset(settings.ai.provider);

  const modelDropdownValue =
    settings.ai.model && getModelsForProvider(settings.ai.provider).includes(settings.ai.model)
      ? settings.ai.model
      : settings.ai.model || preset.defaultModel;

  const testConnection = useCallback(async () => {
    setTestStatus("testing");
    setTestMessage(null);
    try {
      const response = await fetch(`${settings.ai.endpoint.replace(/\/+$/, "")}/models`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          ...(settings.ai.apiKey && preset.authHeader === "Authorization"
            ? { Authorization: `Bearer ${settings.ai.apiKey}` }
            : settings.ai.apiKey
              ? { "x-api-key": settings.ai.apiKey }
              : {}),
        },
      });
      if (response.ok) {
        setTestStatus("ok");
        setTestMessage("Connection successful.");
      } else {
        setTestStatus("fail");
        setTestMessage(`Connection failed (HTTP ${response.status}).`);
      }
    } catch (error) {
      setTestStatus("fail");
      setTestMessage(
        error instanceof Error ? error.message : "Connection failed.",
      );
    }
  }, [settings.ai, preset]);

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        ref={sectionRef}
        className="dialog settings-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <h2>Settings</h2>

        <div className="settings-field">
          <label htmlFor="settings-theme">Theme</label>
          <select
            id="settings-theme"
            className="settings-select"
            value={settings.theme}
            onChange={(event) =>
              onChange({ ...settings, theme: event.target.value as ThemeChoice })
            }
          >
            {THEME_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div className="settings-field">
          <label htmlFor="settings-autosave">Autosave</label>
          <select
            id="settings-autosave"
            className="settings-select"
            value={settings.autosaveMs}
            onChange={(event) =>
              onChange({ ...settings, autosaveMs: Number(event.target.value) })
            }
          >
            {AUTOSAVE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <p className="settings-hint">
            Autosave keeps a recovery copy of unsaved drawings. It does not save your files.
          </p>
        </div>

        <div className="settings-field">
          <label htmlFor="settings-ai-enabled">AI diagram</label>
          <input
            id="settings-ai-enabled"
            type="checkbox"
            checked={settings.ai.enabled}
            onChange={(event) =>
              onChange({
                ...settings,
                ai: { ...settings.ai, enabled: event.target.checked },
              })
            }
          />
          <span className="settings-hint">
            Enable AI diagram generation (sends prompts to an external AI service).
          </span>
        </div>

        <div className="settings-field">
          <label htmlFor="settings-ai-provider">AI provider</label>
          <select
            id="settings-ai-provider"
            className="settings-select"
            value={settings.ai.provider}
            onChange={(event) => {
              const next = event.target.value as typeof settings.ai.provider;
              const p = getProviderPreset(next);
              // Switching provider resets endpoint/model to that provider's
              // defaults instead of carrying over another service's values.
              setCustomModelOpen(false);
              setCustomModelValue("");
              setTestStatus("idle");
              setTestMessage(null);
              onChange({
                ...settings,
                ai: {
                  ...settings.ai,
                  provider: next,
                  endpoint: p.defaultEndpoint,
                  model: p.defaultModel,
                },
              });
            }}
          >
            {AI_PROVIDERS.map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.label}
              </option>
            ))}
          </select>
        </div>

        <div className="settings-field">
          <label htmlFor="settings-ai-endpoint">Endpoint URL</label>
          <input
            id="settings-ai-endpoint"
            className="settings-input"
            type="text"
            value={settings.ai.endpoint}
            placeholder={preset.defaultEndpoint}
            onChange={(event) =>
              onChange({
                ...settings,
                ai: { ...settings.ai, endpoint: event.target.value },
              })
            }
          />
        </div>

        <div className="settings-field">
          <label htmlFor="settings-ai-model">Model</label>
          <div className="settings-model-row">
            <select
              id="settings-ai-model"
              className="settings-select"
              value={modelDropdownValue}
              onChange={(event) => {
                const val = event.target.value;
                if (val === "__custom__") {
                  setCustomModelOpen(true);
                } else {
                  onChange({
                    ...settings,
                    ai: { ...settings.ai, model: val },
                  });
                }
              }}
            >
              {getModelsForProvider(settings.ai.provider).map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
              <option key="__custom__" value="__custom__">
                Custom…
              </option>
            </select>
            {customModelVisible && (
              <input
                className="settings-input"
                type="text"
                value={customModelValue}
                placeholder="Enter model name"
                onChange={(event) =>
                  setCustomModelValue(event.target.value)
                }
                onBlur={() => {
                  if (customModelValue.trim()) {
                    onChange({
                      ...settings,
                      ai: { ...settings.ai, model: customModelValue.trim() },
                    });
                    setCustomModelOpen(false);
                  }
                }}
                autoFocus
              />
            )}
          </div>
        </div>

        <div className="settings-field">
          <label htmlFor="settings-ai-key">API key</label>
          <input
            id="settings-ai-key"
            className="settings-input"
            type={settings.ai.provider === "ollama" || settings.ai.provider === "lmstudio" ? "text" : "password"}
            value={settings.ai.apiKey}
            placeholder={preset.keyPlaceholder}
            disabled={!preset.requiresKey}
            onChange={(event) =>
              onChange({
                ...settings,
                ai: { ...settings.ai, apiKey: event.target.value },
              })
            }
          />
          {preset.requiresKey ? null : <span className="settings-hint">Not required for local providers.</span>}
        </div>

        <div className="settings-field ai-test">
          <button
            type="button"
            onClick={testConnection}
            disabled={testStatus === "testing" || !settings.ai.endpoint}
          >
            {testStatus === "testing" ? "Testing…" : "Test connection"}
          </button>
          {testStatus === "ok" && <span className="settings-hint ai-ok">{testMessage}</span>}
          {testStatus === "fail" && <span className="settings-hint ai-fail">{testMessage}</span>}
        </div>

        <div className="dialog-actions">
          <button type="button" className="primary" onClick={onClose}>
            Done
          </button>
        </div>
      </section>
    </div>
  );
}
