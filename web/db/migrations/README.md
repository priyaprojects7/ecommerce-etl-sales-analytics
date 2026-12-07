# PULSE database migrations

Run these SQL files in the Neon SQL Editor, in order, against the database configured by the PULSE production deployment:

1. `0001_initial_schema.sql`
2. `0002_auth_and_workspaces.sql`
3. `0003_persistent_datasets_and_chat.sql`

The third migration adds:
- `pulse_dataset_version_data`: uploaded source records stored with each dataset version.
- `pulse_chat_messages`: account-scoped AI conversation messages for cross-device history.
- A workspace/name unique index used to append versions when the same dataset is uploaded again.

Do not run only migration 0003 on a database that has not had migrations 0001 and 0002 applied.

## Current storage limits

The initial dataset persistence implementation stores tabular records as JSONB in Neon. The authenticated upload API accepts up to 25,000 rows and 3.5 MB of serialized record data per version. Larger files require object storage (for example, S3 or an equivalent) and should not be sent through the current JSON upload endpoint.

Dataset versions are retained separately. The dashboard restores the latest version on sign-in and provides a version selector for earlier versions of the latest named dataset.

Chat history is stored per signed-in user and private workspace. The API returns the latest 200 messages.
