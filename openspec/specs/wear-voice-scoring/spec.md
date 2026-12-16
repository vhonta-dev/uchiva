# wear-voice-scoring Specification

## Purpose

Allow an organizer holding a paddle to operate the active game by speaking player names to a paired watch or the web scoreboard.

## Requirements

### Requirement: Score successive rallies hands-free

Wear OS SHALL begin listening automatically when an opted-in organizer opens an eligible game. The web scoreboard SHALL require activation for the selected game. Both SHALL interpret successive commands in English, Ukrainian or Czech without a language selection. Whisper on Cloudflare Workers AI SHALL transcribe speech. Commands SHALL refer to the current players by display name or saved spoken alias without requiring per-game setup.

#### Scenario: Both forms mean one point

- **WHEN** the organizer asks for one point for Anna in English, Ukrainian or Czech, including “Point for Anna” and “Anna one”
- **THEN** each distinct accepted utterance awards exactly one point to Anna at any current score

#### Scenario: Hands occupied

- **WHEN** the organizer lowers their wrist, plays another rally, then calls the next point
- **THEN** the listening client handles the next utterance without manual reactivation, the web scoreboard shows the confirmed save, and Wear OS vibrates after a confirmed save

#### Scenario: Uncertain player

- **WHEN** a name matches both players or a phrase cannot be resolved
- **THEN** the score stays the same and the listening client asks the organizer to try again with a distinct spoken name

#### Scenario: Command interpreter returns an invalid target

- **WHEN** the interpreter returns an invalid response or a point for an ID outside the active game's roster
- **THEN** the score and history stay the same

#### Scenario: A short pause within a command

- **WHEN** the organizer says a player's name, pauses for less than one second, and then says “one”
- **THEN** both parts reach the recognizer in the same clip and a name alone does not award a point

#### Scenario: A brief sound follows a command

- **WHEN** a brief isolated sound crosses the capture threshold after the organizer finishes speaking
- **THEN** the watch or web scoreboard can finish the current clip without waiting for another full one-second pause

#### Scenario: A malformed transcript

- **WHEN** Whisper returns `.4 V` or another transcript that lacks a complete accepted command
- **THEN** the score stays the same and the listening client reports an unclear command

#### Scenario: Open an eligible Wear game

- **WHEN** an organizer with voice enabled and microphone permission opens their game and the watch receives a current authorized snapshot
- **THEN** the watch starts listening without a per-game activation step

#### Scenario: Keep voice muted

- **WHEN** the organizer mutes voice on Wear OS
- **THEN** the watch stops capture and keeps voice muted across game opens and reconnects until the organizer enables it again

### Requirement: Keep voice actions scoped to the game

Voice commands SHALL use the same authenticated point and correction rules as manual controls. Only a final, unambiguous point or undo command in an active voice session for the organizer SHALL cause a write. Voice undo SHALL act only on the latest eligible point. Redo SHALL remain available through eligible manual controls.

#### Scenario: Cancel the previous point in natural language

- **WHEN** the organizer says “Canceled”, “Скасовано”, “Zrušeno”, or another clear request to undo the previous point in one of the three languages
- **THEN** the system undoes the last eligible point in the active game

#### Scenario: Request spoken redo

- **WHEN** the organizer asks to redo or restore a point by voice
- **THEN** the score and history stay the same

#### Scenario: Repeated delivery of one clip

- **WHEN** delivery, transcription, or scoring is retried for the same utterance ID
- **THEN** at most one action reaches the saved history

#### Scenario: Game or account changes

- **WHEN** the game selection or account changes, the watch locks or leaves the foreground, the web scoreboard becomes hidden or is left, or the organizer turns off voice before transcription returns
- **THEN** capture for that session stops and the late result cannot start a scoring action for either game

#### Scenario: Listening unavailable

- **WHEN** microphone permission is refused, the browser cannot capture audio, the paired phone or backend is unreachable, or Whisper is unavailable
- **THEN** the affected client reports the condition and keeps eligible manual controls visible
- **AND** the web requires activation again, and Wear OS resumes only when the underlying condition has cleared and the same game is validated

#### Scenario: Only the organizer can listen for scoring commands

- **WHEN** a spectator or the other player opens the Wear game, or the selected game becomes ineligible for voice scoring
- **THEN** the watch does not capture gameplay audio for voice scoring

#### Scenario: The score save could have committed

- **WHEN** Wear OS has sent a save and the outcome is uncertain
- **THEN** the watch prompts the organizer to check the score, reconciles the original utterance and saved game state, and pauses new voice commands until the outcome is known or the organizer checks a fresh score and explicitly resumes

### Requirement: Limit audio to the armed game

Wear OS SHALL disclose cloud transcription and obtain opt-in before automatic capture. Web SHALL disclose cloud transcription before game activation. Capture SHALL be limited to the enabled, eligible view. Wear OS SHALL send bounded speech clips through the paired phone. Web SHALL send its own bounded clips to the authenticated API. The system SHALL discard audio after processing and exclude clips and transcripts from logs and persistent storage.

#### Scenario: Silence and rally breaks

- **WHEN** the listening client detects no speech during a rally break
- **THEN** no audio is uploaded for that interval and the client stays ready for the next utterance

#### Scenario: Connection lost during play

- **WHEN** a selected game's voice session loses its connection
- **THEN** the client discards unsent audio and reconnecting does not cause a prior clip to be transcribed or scored

#### Scenario: First use or permission denied

- **WHEN** the organizer has not opted in or has denied the microphone permission on Wear OS
- **THEN** the watch does not begin capture and the organizer can still score manually

### Requirement: Preview cloud recognition

The organizer SHALL be able to preview speech from the same microphone and Whisper path each client uses for live voice scoring. Preview SHALL display the final transcript and matched action or distinguish capture, transport, transcription, and command matching failures.

#### Scenario: A valid command in preview

- **WHEN** the organizer speaks a valid command in preview
- **THEN** the client shows the transcript and intended action while the score and history stay the same

### Requirement: Resolve spoken aliases for the active game's players

For each new interpretation in preview or live scoring, the system SHALL use the two active players' IDs, current display names, and saved aliases. A scoring command that clearly identifies one player by a saved alias SHALL resolve to that player's ID. A bare alias or a command whose player reference fits both players SHALL leave the score and history unchanged. The system SHALL send the roster to Gemma when a command requires natural-language interpretation.

#### Scenario: An alias identifies a player

- **WHEN** the organizer says “Point for V” and V is a saved alias that identifies just one of the two players
- **THEN** preview shows a point for that player's display name or live scoring awards one point under the existing scoring rules

#### Scenario: A complete scoring phrase matches directly

- **WHEN** the transcript exactly matches a supported scoring phrase for one player's unambiguous name or alias, or a supported undo phrase
- **THEN** the system resolves the action without waiting for a second model response

#### Scenario: A shared name is ambiguous

- **WHEN** the spoken name matches both players through their display names, aliases, or one of each
- **THEN** the app reports an unclear command and preserves the score and history

#### Scenario: An alias changes during a game

- **WHEN** a player renames their profile or edits or removes a saved alias while voice scoring is armed
- **THEN** clips processed after the save use the updated profile without rearming

#### Scenario: A name belongs to someone outside the game

- **WHEN** a scoring command refers only to the alias of a player outside the active game
- **THEN** the system leaves the score and history unchanged

### Requirement: Show voice activity around the Wear OS scoreboard

While voice scoring listens on Wear OS, the points page SHALL use a scoreboard-edge glow to distinguish listening, recording, and waiting. Wear voice cues, status, consent, and controls SHALL follow the Uchiva Design System. Brightness, pulse, and accessible status SHALL convey changes without relying on color alone. Actionable errors SHALL be available to assistive technology and on the actions page. Routine state text stays off the points page.

#### Scenario: An armed session hears a command

- **WHEN** voice scoring is ready, detects speech for a command, and sends the clip for recognition
- **THEN** the edge changes from a soft steady listening glow to a brighter pulsing recording glow, then to a dimmer steady waiting glow until the response is resolved
- **AND** a ready session then returns to the listening glow

#### Scenario: Speech arrives during a pending request

- **WHEN** another sound or command is detected before recognition or saving completes
- **THEN** the edge continues to show waiting while the previous request is pending

#### Scenario: Voice scoring stops or encounters an error

- **WHEN** the organizer mutes voice scoring or the session stops because microphone access or the connection is unavailable
- **THEN** the listening glow clears and the actions page shows any actionable error

#### Scenario: A clip can safely be retried

- **WHEN** a clip is discarded, unclear, or fails before a save can have committed
- **THEN** the watch shows a brief distinct failure glow, speaks a short “Try again” prompt when local audio is available, and allows a fresh command when capture is ready
- **AND** the watch does not interpret its own prompt as a scoring command

#### Scenario: Animation or local speech is unavailable

- **WHEN** animations are disabled or local speech cannot play
- **THEN** the watch represents recording and failure with a steady treatment and an accessible state, and retains the actionable message

#### Scenario: Preview a command

- **WHEN** the organizer uses voice preview
- **THEN** the actions page still shows the transcript and matched action or the failure

### Requirement: Diagnose interruptions in the voice scoring path

The system SHALL make voice session and utterance outcomes distinguishable across capture, transport, recognition, and save using correlated statuses and durations. Diagnostics SHALL exclude audio, transcripts, spoken aliases, and account credentials, and SHALL NOT create game history entries.

#### Scenario: An attempt ends before the API receives a clip

- **WHEN** Wear OS detects speech but discards a clip or fails to deliver it to the paired phone
- **THEN** diagnostics on the watch distinguish capture discard from delivery failure without requiring a matching server request

#### Scenario: A clip reaches the service

- **WHEN** a submitted clip is interpreted, rejected, or saved
- **THEN** the phone relay and server can correlate the completed stages and distinguish an unclear command, a transport failure, and a confirmed save without exposing the command content

#### Scenario: The session stops or resumes

- **WHEN** an interruption ends or restarts Wear capture
- **THEN** diagnostics record the stop or resume reason, including a lifecycle, permission, or connection change
