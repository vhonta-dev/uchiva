import { useState } from "react";
import type { Profile, ProfileUpdate } from "@/entities/player";
import { RequestError } from "@/shared/ui/request-state";

export function ProfileEditor({
  profile,
  saving,
  error,
  save,
  cancel,
}: {
  profile: Profile;
  saving: boolean;
  error: Error | null;
  save: (update: ProfileUpdate) => void;
  cancel: () => void;
}) {
  const [original] = useState(profile);
  const [name, setName] = useState(original.displayName);
  const displayName = name.trim();
  const canSave =
    !saving &&
    displayName.length > 0 &&
    displayName !== original.displayName.trim();

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave) save({ displayName });
      }}
    >
      <label className="field max-w-md">
        Display name
        <input
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
          maxLength={160}
          required
          disabled={saving}
        />
      </label>
      {error && <RequestError error={error} />}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="action" disabled={!canSave}>
          {saving ? "Saving…" : "Save profile"}
        </button>
        <button
          type="button"
          className="action"
          onClick={cancel}
          disabled={saving}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
