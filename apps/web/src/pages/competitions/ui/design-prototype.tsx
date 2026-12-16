import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import "./design-prototype.css";

// Compare a roster-and-games layout with a live-game-first layout on web and Android.
const players = ["Maya Chen", "Alex Novak", "Sam Rivera", "Jo Martin"] as const;
const liveGames = [
  { players: [players[0], players[1]], scores: [8, 6], status: "Live" },
  { players: [players[2], players[3]], scores: [10, 10], status: "Live" },
  { players: [players[1], players[2]], scores: [11, 7], status: "Finished" },
] as const;
const endedGames = [
  { ...liveGames[0], scores: [11, 6], status: "Finished" },
  { ...liveGames[1], status: "Abandoned" },
  liveGames[2],
] as const;

type GameDraft = { first: string; second: string; target: number };
type PreviewGame = GameDraft & {
  firstScore: number;
  secondScore: number;
  startedAt: number;
  endedAt?: number;
};

function startGame({ first, second, target }: GameDraft): PreviewGame {
  return {
    first,
    second,
    target,
    firstScore: 0,
    secondScore: 0,
    startedAt: Date.now(),
  };
}

function isFinished(game: PreviewGame) {
  return (
    Math.max(game.firstScore, game.secondScore) >= game.target &&
    Math.abs(game.firstScore - game.secondScore) >= 2
  );
}

function playerTint(name: string) {
  const palette = ["#fbecef", "#eef4fb", "#f0edf8", "#e9f4ed", "#fbf1e2"];
  const hash = [...name].reduce(
    (value, char) => (value * 31 + char.charCodeAt(0)) >>> 0,
    0,
  );
  return palette[hash % palette.length];
}

function GameClock({ game }: { game: PreviewGame }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (game.endedAt !== undefined) return;
    const interval = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [game.endedAt]);
  const seconds = Math.max(
    0,
    Math.floor(((game.endedAt ?? now) - game.startedAt) / 1000),
  );
  const elapsed = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <span className="design-clock" role="timer" aria-label="Elapsed game time">
      {elapsed}
    </span>
  );
}

const emptyDraft = { first: "", second: "", target: 11 };

const directions = ["Neutral", "Match-first"] as const;
const states = ["Live", "Empty", "Ended"] as const;
type PreviewState = (typeof states)[number];

function Mark() {
  return (
    <span aria-hidden="true" className="design-mark">
      <i />
    </span>
  );
}

function PlayerName({ name, photo }: { name: string; photo: string | null }) {
  const initials = name
    .split(" ")
    .map((word) => word[0])
    .join("");
  return (
    <span className="design-player">
      <span className="design-avatar" aria-hidden="true">
        {photo && name === players[0] ? <img src={photo} alt="" /> : initials}
      </span>
      {name}
    </span>
  );
}

function Status({ label }: { label: string }) {
  return (
    <span className="design-status" data-status={label}>
      {label}
    </span>
  );
}

function CompetitionPreview({
  phone,
  matchFirst,
  state,
  photo,
}: {
  phone: boolean;
  matchFirst: boolean;
  state: PreviewState;
  photo: string | null;
}) {
  const hasPlayers = state !== "Empty";
  const games =
    state === "Empty" ? [] : state === "Ended" ? endedGames : liveGames;
  const ongoing = games.filter((game) => game.status === "Live").length;
  const roster = (
    <section className="design-roster">
      <h3>
        Roster <small>{hasPlayers ? players.length : 0}</small>
      </h3>
      {hasPlayers ? (
        <ul>
          {players.map((player) => (
            <li key={player}>
              <PlayerName name={player} photo={photo} />
            </li>
          ))}
        </ul>
      ) : (
        <p>No players yet.</p>
      )}
    </section>
  );
  return (
    <article
      className={`design-screen ${phone ? "design-phone" : ""} ${matchFirst ? "design-match-first" : ""}`}
    >
      <header className="design-app-header">
        <span>
          <Mark /> Uchiva
        </span>
        <span>Competitions</span>
      </header>
      <div className="design-content">
        <div className="design-title">
          <div>
            <p className="design-meta">Competitions / Detail</p>
            <h2>Friday Ladder</h2>
          </div>
          <Status label={state === "Ended" ? "Ended" : "Open"} />
        </div>
        <div className="design-panels">
          {!matchFirst && roster}
          <section className="design-games">
            <h3>
              Games{" "}
              <small>
                {ongoing
                  ? `${ongoing} ongoing · ${games.length} total`
                  : games.length}
              </small>
            </h3>
            {games.length ? (
              <div className="design-game-list">
                {games.map((game) => (
                  <article className="design-game" key={game.players.join("/")}>
                    <header className="design-game-header">
                      <Status label={game.status} />
                      <span className="design-meta">First to 11</span>
                    </header>
                    {game.players.map((name, index) => (
                      <div className="design-score-row" key={name}>
                        <PlayerName name={name} photo={photo} />
                        <strong>{game.scores[index]}</strong>
                      </div>
                    ))}
                  </article>
                ))}
              </div>
            ) : (
              <p>No games scheduled.</p>
            )}
          </section>
          {matchFirst && roster}
        </div>
      </div>
    </article>
  );
}

function GameFlow({
  phone,
  draft,
  setDraft,
  game,
  setGame,
  photo,
}: {
  phone: boolean;
  draft: GameDraft;
  setDraft: (draft: GameDraft) => void;
  game: PreviewGame | null;
  setGame: (game: PreviewGame | null) => void;
  photo: string | null;
}) {
  const valid = draft.first && draft.second && draft.first !== draft.second;
  const finished = game && isFinished(game);

  return (
    <article className={`design-screen ${phone ? "design-phone" : ""}`}>
      <header className="design-app-header">
        <span>
          <Mark /> Uchiva
        </span>
        <span>Friday Ladder</span>
      </header>
      <div className="design-content design-flow">
        {game ? (
          <>
            <div className="design-title">
              <h2>Scoreboard</h2>
              <Status label={finished ? "Finished" : "Live"} />
            </div>
            <div className="design-game-meta">
              <p className="design-game-progress">
                First to {game.target} · Win by 2
              </p>
              <GameClock game={game} />
            </div>
            <div className="design-scoring">
              {(["first", "second"] as const).map((side) => {
                const name = game[side];
                const scoreKey =
                  side === "first" ? "firstScore" : "secondScore";
                const score = game[scoreKey];
                const winner =
                  finished &&
                  score === Math.max(game.firstScore, game.secondScore);
                return (
                  <section
                    key={side}
                    aria-label={name}
                    className={
                      finished && !winner
                        ? "design-scoring-runner-up"
                        : undefined
                    }
                    style={{ backgroundColor: playerTint(name) }}
                  >
                    <PlayerName name={name} photo={photo} />
                    <strong
                      className={
                        winner
                          ? "design-score design-winning-score"
                          : "design-score"
                      }
                    >
                      {score}
                      {winner && (
                        <>
                          <span className="sr-only"> · Winner</span>
                          <span className="design-sparks" aria-hidden="true">
                            <i />
                            <i />
                            <i />
                            <i />
                            <i />
                            <i />
                            <i />
                            <i />
                            <i />
                            <i />
                          </span>
                        </>
                      )}
                    </strong>
                    {!finished && (
                      <button
                        type="button"
                        className="design-primary"
                        aria-label={`Add point for ${name}`}
                        onClick={() => {
                          const next = { ...game, [scoreKey]: score + 1 };
                          setGame(
                            isFinished(next)
                              ? { ...next, endedAt: Date.now() }
                              : next,
                          );
                        }}
                      >
                        +1 point
                      </button>
                    )}
                  </section>
                );
              })}
            </div>
            {finished && (
              <button
                type="button"
                className="design-primary"
                onClick={() => setGame(startGame(game))}
              >
                Rematch
              </button>
            )}
            <button
              type="button"
              className="design-secondary"
              onClick={() => setGame(null)}
            >
              Set up another game
            </button>
          </>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (valid) setGame(startGame(draft));
            }}
          >
            <h2>New game</h2>
            <div className="design-game-fields">
              {(["first", "second"] as const).map((side) => (
                <label key={side}>
                  {side === "first" ? "First player" : "Second player"}
                  <select
                    required
                    value={draft[side]}
                    onChange={(event) =>
                      setDraft({ ...draft, [side]: event.currentTarget.value })
                    }
                  >
                    <option value="">Choose a player</option>
                    {players.map((name) => (
                      <option
                        key={name}
                        value={name}
                        disabled={
                          draft[side === "first" ? "second" : "first"] === name
                        }
                      >
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <label>
                Play to
                <select
                  value={draft.target}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      target: Number(event.currentTarget.value),
                    })
                  }
                >
                  <option value={11}>11 points</option>
                  <option value={21}>21 points</option>
                </select>
              </label>
            </div>
            <p className="design-meta">Win by 2 points.</p>
            <button className="design-primary" type="submit" disabled={!valid}>
              Start game
            </button>
            <button
              className="design-secondary"
              type="button"
              onClick={() =>
                setGame({
                  first: players[2],
                  second: players[3],
                  target: 11,
                  firstScore: 10,
                  secondScore: 10,
                  startedAt: Date.now(),
                })
              }
            >
              Try a tied game
            </button>
          </form>
        )}
      </div>
    </article>
  );
}

export default function DesignPrototype() {
  const [params, setParams] = useSearchParams();
  const matchFirst = params.get("variant") === "B";
  const view = params.get("view");
  const showFlow =
    view === "game" ||
    (!view && !params.has("variant") && !params.has("state"));
  const [draft, setDraft] = useState<GameDraft>(emptyDraft);
  const [game, setGame] = useState<PreviewGame | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (photo) URL.revokeObjectURL(photo);
    };
  }, [photo]);
  const state = states.find((value) => value === params.get("state")) ?? "Live";
  const title = directions[Number(matchFirst)];

  useEffect(() => {
    function switchDirection(event: KeyboardEvent) {
      if (
        showFlow ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        !(event.target instanceof HTMLElement) ||
        event.target.closest("input, textarea, select, [contenteditable]")
      )
        return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        setParams(
          { view: "detail", variant: matchFirst ? "A" : "B", state },
          { replace: true },
        );
      }
    }
    window.addEventListener("keydown", switchDirection);
    return () => window.removeEventListener("keydown", switchDirection);
  }, [matchFirst, setParams, showFlow, state]);

  return (
    <main className="design-prototype">
      <header className="design-review-header">
        <div>
          <p className="design-meta">Design prototype</p>
          <h1>{showFlow ? "Game flow" : title}</h1>
        </div>
        <nav className="design-options" aria-label="Prototype view">
          <button
            type="button"
            aria-pressed={showFlow}
            onClick={() => setParams({ view: "game" })}
          >
            Game flow
          </button>
          <button
            type="button"
            aria-pressed={!showFlow}
            onClick={() => setParams({ view: "detail" })}
          >
            Competition detail
          </button>
        </nav>
        {!showFlow && (
          <fieldset className="design-options" aria-label="Competition state">
            {states.map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={value === state}
                onClick={() =>
                  setParams(
                    {
                      view: "detail",
                      variant: matchFirst ? "B" : "A",
                      state: value,
                    },
                    { replace: true },
                  )
                }
              >
                {value}
              </button>
            ))}
          </fieldset>
        )}
      </header>
      <div className="design-previews">
        {(["Web", "Android phone"] as const).map((platform) => (
          <section key={platform}>
            <h2 className="design-preview-label">{platform}</h2>
            {showFlow ? (
              <GameFlow
                phone={platform === "Android phone"}
                draft={draft}
                setDraft={setDraft}
                game={game}
                setGame={setGame}
                photo={photo}
              />
            ) : (
              <CompetitionPreview
                phone={platform === "Android phone"}
                matchFirst={matchFirst}
                state={state}
                photo={photo}
              />
            )}
          </section>
        ))}
      </div>
      <section className="design-identity">
        <h2>Player photo preview</h2>
        <div className="design-photo-controls">
          <label>
            Try a photo for Maya Chen
            <input
              type="file"
              accept="image/*"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) setPhoto(URL.createObjectURL(file));
                event.currentTarget.value = "";
              }}
            />
          </label>
          {photo && (
            <button type="button" onClick={() => setPhoto(null)}>
              Use initials
            </button>
          )}
        </div>
      </section>
      <section className="design-identity">
        <h2>Logo and app icons</h2>
        <div className="design-identity-samples">
          <figure>
            <div className="design-wordmark">
              <Mark /> Uchiva
            </div>
            <figcaption>Website logo</figcaption>
          </figure>
          <figure>
            <div className="design-favicon">
              <Mark />
            </div>
            <figcaption>16 px favicon</figcaption>
          </figure>
          <figure>
            <div className="design-launcher">
              <Mark />
            </div>
            <figcaption>Android mobile</figcaption>
          </figure>
          <figure>
            <div className="design-launcher design-wear">
              <Mark />
            </div>
            <figcaption>Wear OS</figcaption>
          </figure>
        </div>
      </section>
      {!showFlow && (
        <nav className="design-switcher" aria-label="Design direction">
          {directions.map((direction, index) => (
            <button
              type="button"
              key={direction}
              aria-pressed={direction === title}
              onClick={() =>
                setParams(
                  { view: "detail", variant: index === 0 ? "A" : "B", state },
                  { replace: true },
                )
              }
            >
              {direction}
            </button>
          ))}
        </nav>
      )}
    </main>
  );
}
