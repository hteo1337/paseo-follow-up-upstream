97. **Every agent field takes images** (`every-agent-field-takes-images`). Every field whose words reach an agent (New's
   task and note, the Overseer's reply box, Home's search when it asks the Overseer, an agent's reply box, More context,
   a question's answer and note, the brief card's answer and note, Catch up's note) takes pasted or dropped images on
   desktop web through one component (`client/image-attach.tsx`: `useImageAttachments`, `ImageField`), never a
   per-surface copy, and shows that component's one Add image button (`AttachImageButton`: the system file picker
   where the platform has one, as Paseo's composer opens it; under the field, or among a one-line field's own
   controls); a phone draws nothing (no image picker for plugin fields) and keeps no space. One set of caps
   (`shared/images.ts`: PNG, JPEG, GIF, WebP; 6 a message, 5 MB each, 20 MB in all) refuses past a cap up front with the
   reason (invariant 8). One rule says who takes them (`imageSupport`, `server/image-support.ts`), asked once per
   recipient when the first image is added (`follow.image-support`), and a recipient that can't says so on the field
   with Send held, never after Send. Images ride their message under invariant 36: stored as files under
   `plugin-data/follow-up/images/` (0600), referenced from `queue.json` (or `dispatch.json`) and never inlined, read
   again on a resend, and removed once the item is delivered or cancelled (a worker start sweeps any file nothing
   references); New's go with the new agent's first message (`agents.create`). The Overseer's ask and the reply boxes
   send straight through Paseo, as their words do. Until a send is confirmed its images stay kept under the field's
   key (`client/unsent-images.ts`, memory only), so a failure never drops them: the box (closed and opened again
   included) shows them, a question's Retry sends them again (pending-answers counts them, and after a reload says
   they weren't kept), and only a confirmed send clears them. A card with several fields and one image set draws its
   thumbnails once. Agent tools behind those actions take `images: [<local path>]`,
   each a readable regular file, an image by its first bytes, under the cap, named with its size in the dry run's plan.
   2026-11-23, the developer: "also make sure the 'New' panel can receive images pasted, and also the other
   conversations you have implemented like the overseer". Guarded by `tests/every-agent-field-takes-images.test.ts`
   (every client TextInput classified: agent-bound inside ImageField, or why not), `tests/pasted-images.test.ts`,
   `tests/unsent-images.test.ts`, `tests/attach-images.test.ts` and `tests/native-render.test.ts`.
