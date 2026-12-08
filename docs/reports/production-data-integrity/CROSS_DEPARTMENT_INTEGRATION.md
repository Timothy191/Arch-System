# Cross-Department Integration Architecture

## Sharing & Visibility Policy

| Origin Department | Authorized Visibility                             | Mechanism                                                                                                            |
| ----------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Production**    | Production, Control Room, Engineering             | `shared_with_departments` includes `'control-room'` & `'engineering'` via `auto_share_breakdown_with_control_room()` |
| **Engineering**   | Engineering, Control Room                         | `shared_with_departments` includes `'control-room'`                                                                  |
| **Control Room**  | Control Room + explicit `shared_with_departments` | Preserved per-record                                                                                                 |

## Source Report Ownership

- `control_room_shift_reports` now includes `shared_with_departments JSONB NOT NULL DEFAULT '[]'::jsonb` with a GIN index.
- Report `8ecca283-fad2-469c-8b73-2c2cb886af72` is owned by Production (`d03eb891-ca1f-40df-90c7-ba0104303b71`) and shared with `["control-room"]`.
