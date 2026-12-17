# Spec Delta

## REMOVED Requirements

### Requirement: Score successive rallies hands-free

**Reason** Voice scoring has been retired on Watch and web.
**Migration** Use the manual scoring controls on the watch, phone, or web.

### Requirement: Keep voice actions scoped to the game

**Reason** Voice no longer creates points or corrections.
**Migration** Keep the existing authorization and idempotency rules for manual points and corrections.

### Requirement: Limit audio to the armed game

**Reason** Uchiva no longer collects score-related audio.
**Migration** Remove capture, microphone permissions, and the audio upload and relay interfaces.

### Requirement: Preview cloud recognition

**Reason** Uchiva no longer offers recognition.
**Migration** Remove the preview and transcription integrations.

### Requirement: Resolve spoken aliases for the active game's players

**Reason** The scoring workflow uses manual controls.
**Migration** Remove voice name matching and stored spoken aliases.

### Requirement: Show voice activity around the Wear OS scoreboard

**Reason** There is no listening, recording, or recognition state to display.
**Migration** Remove voice feedback and retain manual point and switch-hands feedback.

### Requirement: Diagnose interruptions in the voice scoring path

**Reason** The voice transport and recognition workflow have been removed.
**Migration** Remove voice-specific diagnostics and keep operational diagnostics for manual scoring.
