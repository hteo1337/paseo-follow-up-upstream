import { useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { Field } from "./field";
import { useText } from "./i18n";
import { Text } from "./text";
import { Button, text, type Theme } from "./kit";
import { SettingsRow } from "@getpaseo/plugin/client/ui";
import { Disclosure } from "./settings-shell";
import type { SourcesChange, SourcesView } from "../shared/brief-sources";

/**
 * The MCP endpoint (server/http-mcp.ts, docs/morning-brief.md#the-mcp-endpoint), under Connections: one Streamable
 * HTTP MCP endpoint sources are read from first. A fold (the one Disclosure, so Settings search finds its rows and
 * opens it, invariant 268); its line says whether reads go through it and how many, or why it couldn't serve. The fields take a URL, a key file path (never the key) and the key's header; Save checks
 * the file and asks the endpoint at once. The same setting is `set_compass` `inputs.endpoint` (agent parity).
 */
export function EndpointFold({ data, busy, onChange, warn, theme, compact }: { data: SourcesView; busy: boolean; onChange: (change: SourcesChange) => void; warn: (line: string) => ReactNode; theme: Theme; compact: boolean }) {
  const tr = useText();
  const c = theme.colors; const t = text(c, compact);
  const hosts = data.hosts;
  const set = hosts?.endpoint ?? null;
  const [url, setUrl] = useState(set?.url ?? ""); const [keyFile, setKeyFile] = useState(set?.keyFile ?? ""); const [header, setHeader] = useState(set?.header ?? "Authorization");
  useEffect(() => { setUrl(set?.url ?? ""); setKeyFile(set?.keyFile ?? ""); setHeader(set?.header ?? "Authorization"); }, [set?.url, set?.keyFile, set?.header]);
  const line = !set ? tr("compass.endpoint.off") : hosts?.served === "http" ? tr("compass.endpoint.readsThrough", { count: hosts.reads.http }) : null;
  // Each field in the type scale, so it follows Interface size.
  const input = (label: string, value: string, onText: (v: string) => void) => <Field accessibilityLabel={label} value={value} onChangeText={onText} autoCapitalize="none" autoCorrect={false} placeholderTextColor={c.foregroundMuted}
    style={[t.body, { minWidth: 220, borderWidth: 1, borderColor: c.border, borderRadius: 6, paddingHorizontal: 8, paddingVertical: compact ? 10 : 6, color: c.foreground, fontFamily: "monospace" }]} />;
  return <View style={{ gap: 6 }}>
    {hosts?.endpointError ? warn(hosts.endpointError) : line && <Text style={t.meta}>{line}</Text>}
    <Disclosure id="brief.endpoint" title={tr("compass.endpoint.title")} defaultOpen={false} theme={theme} compact={compact}>
      {/* Settings rows with static labels: Settings search finds each one and opens this fold (invariant 268). */}
      <SettingsRow label={tr("compass.endpoint.url")}>{input(tr("compass.endpoint.url"), url, setUrl)}</SettingsRow>
      <SettingsRow label={tr("compass.endpoint.keyFile")} hint={tr("compass.endpoint.keyFileHint")}>{input(tr("compass.endpoint.keyFile"), keyFile, setKeyFile)}</SettingsRow>
      <SettingsRow label={tr("compass.endpoint.header")} hint={tr("compass.endpoint.headerHint")}>{input(tr("compass.endpoint.header"), header, setHeader)}</SettingsRow>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, padding: compact ? 16 : 14 }}>
        <Button title={tr("compass.endpoint.save")} kind="secondary" theme={theme} compact={compact} loading={busy} disabled={!url.trim() || !keyFile.trim()}
          onPress={() => onChange({ endpoint: { url: url.trim(), keyFile: keyFile.trim(), header: header.trim() || "Authorization" } })} />
        {set && <Button title={tr("compass.endpoint.stop")} kind="ghost" theme={theme} compact={compact} disabled={busy} onPress={() => onChange({ endpoint: null })} />}
      </View>
    </Disclosure>
  </View>;
}
