/** Compass and the morning brief's settings and sources (client/compass-settings.tsx, morning-brief-settings.tsx, source-*.tsx, why-it-matters.tsx). */
import { texts } from "./define";

export default texts(() => ({
  compass: {
    endpoint: {
      title: ["MCP endpoint",
        "Fold title in Settings → Sources → Connections for one MCP server address Follow-up reads its sources from first. Keep MCP as is."],
      off: ["Not set. Sources are read through your MCP servers as usual.",
        "Line under the MCP endpoint fold when no endpoint is set."],
      readsThrough_one: ["Reads go through the endpoint · {{count}} read since Follow-up started",
        "Line when the MCP endpoint served the sources; count is how many reads went through it."],
      readsThrough_other: ["Reads go through the endpoint · {{count}} reads since Follow-up started",
        "Plural of the line when the MCP endpoint served the sources."],
      url: ["Endpoint URL",
        "Label of the field for the MCP endpoint's address, like http://127.0.0.1:8080/mcp."],
      keyFile: ["Key file",
        "Label of the field for the path of a file that holds the endpoint's key. The key itself is never typed here."],
      keyFileHint: ["A file only you can read (chmod 600) holding the key. Follow-up reads it when it connects and never stores or shows the key.",
        "Hint under the Key file field."],
      header: ["Key header",
        "Label of the field for the HTTP header the key is sent in, like Authorization or X-API-Key."],
      headerHint: ["Authorization sends Bearer and the key; any other header sends the key as it is.",
        "Hint under the Key header field."],
      save: ["Save and check",
        "Button that saves the MCP endpoint and asks it for its tools at once."],
      stop: ["Stop using it",
        "Button that removes the MCP endpoint setting; sources are then read the usual way."],
    },
  },
}));
