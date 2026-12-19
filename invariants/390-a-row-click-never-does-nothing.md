390. **A row click never does nothing** (`a-row-click-never-does-nothing`). A sidebar-view row whose key the model no
   longer has (it left between the draw and the click) opens what its key names (`rowTarget`, `shared/row-target.ts`:
   its workspace's view or its agent), else shows "That row isn't on your list anymore." Never a silent return.
   Guarded by `tests/assistant-page-polish.test.ts`.
