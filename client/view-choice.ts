import { useEffect, useState, useSyncExternalStore } from "react";
import { useRoutedRpc as useRpc } from "./fleet";
import { useToast } from "@getpaseo/plugin/client/ui";
import { displayRpc, writeDisplay, type DisplayClient } from "../shared/display";
import { mergeViewChoices, shownChoice, viewChoice, type ViewChoiceKey } from "../shared/view-choices";
import { displayValues, publishDisplay, subscribeDisplay } from "./display-store";
import { errorText } from "./kit";

/**
 * One view choice on a Follow-up page (invariant 500, `view-choices-are-kept`): a repository, a tab, a period, a sort.
 * Saved per developer in Display `view_choices`, so a reload, a plugin update or another device opens the page the way
 * the developer left it. `link` is the page's own param for this visit (a link's repository or period): it shows on this
 * visit and never writes. `visit` changes with each new visit (a screen's `n` param), so a new link applies again.
 *
 * The developer's pick shows at once, goes into this client's Display store (another screen of the same page reads it
 * before the write lands) and is saved to the host; a pick that couldn't be saved says so.
 */
export function useViewChoice<T extends string | null>(key: ViewChoiceKey, fallback: T, link?: string | null, visit?: unknown): [T, (value: T) => void] {
  const saved = useSyncExternalStore(subscribeDisplay, () => viewChoice(displayValues(), key), () => undefined);
  const [picked, setPicked] = useState<{ value: T } | null>(null);
  const read = useRpc(displayRpc.read); const write = useRpc(displayRpc.write);
  const toast = useToast();
  // A new visit: its link applies again.
  useEffect(() => { setPicked(null); }, [visit, link]);
  // Another device or an agent changed it: theirs shows.
  useEffect(() => { if (picked && (saved ?? null) !== picked.value) setPicked(null); }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (value: T) => {
    setPicked({ value });
    const now = displayValues();
    if (now) publishDisplay({ ...now, view_choices: mergeViewChoices(now.view_choices, { [key]: value }) });
    const client: DisplayClient = { rpc: (contract, input) => (contract as unknown) === displayRpc.read ? read(input as never) : write(input as never) };
    void writeDisplay(client, values => ({ view_choices: mergeViewChoices(values.view_choices, { [key]: value }) }))
      .then(ok => { if (!ok) toast.error("Couldn't save this choice. It resets when the page reopens."); }, e => toast.error(errorText(e)));
  };
  return [shownChoice(key, { link, picked, saved, fallback }), set];
}
