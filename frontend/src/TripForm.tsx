import {
  ArrowDownUp,
  ArrowRight,
  Clock3,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import PlaceField from "./PlaceField";

export interface TripDraft {
  origin: string;
  destination: string;
  departure: string;
  load: string;
  spacing: 10 | 25 | 50;
}

interface TripFormProps {
  draft: TripDraft;
  mode: "live" | "demo";
  busy: boolean;
  error: string | null;
  onChange: (next: TripDraft) => void;
  onSubmit: () => void;
  onTrySample: () => void;
  onStartLive: () => void;
  onCloseMobile?: () => void;
}

export default function TripForm({
  draft,
  mode,
  busy,
  error,
  onChange,
  onSubmit,
  onTrySample,
  onStartLive,
  onCloseMobile,
}: TripFormProps) {
  const edit = (part: Partial<TripDraft>) => onChange({ ...draft, ...part });
  return (
    <div className="trip-setup">
      <div className="setup-intro">
        <div className="section-overline">PLAN YOUR DRIVE</div>
        <h1>See what the road has ahead.</h1>
        <p>
          Compare truck routes using the weather forecast for when you will
          reach each stretch.
        </p>
      </div>

      {mode === "demo" ? (
        <div className="sample-banner">
          <Sparkles size={17} aria-hidden="true" />
          <span>Sample trip · simulated weather</span>
          <button type="button" onClick={onStartLive}>
            Start my trip
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="sample-link"
          onClick={onTrySample}
          disabled={busy}
        >
          <Sparkles size={16} aria-hidden="true" /> Try a sample trip{" "}
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      )}

      <form
        className="trip-fields"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
        noValidate
      >
        <div className="place-pair">
          <PlaceField
            label="From"
            value={draft.origin}
            onChange={(origin) => edit({ origin })}
            disabled={mode === "demo"}
            placeholder="City, state"
          />
          <button
            type="button"
            className="swap-button"
            aria-label="Swap origin and destination"
            title="Swap origin and destination"
            disabled={mode === "demo"}
            onClick={() =>
              edit({ origin: draft.destination, destination: draft.origin })
            }
          >
            <ArrowDownUp size={17} aria-hidden="true" />
          </button>
          <PlaceField
            label="To"
            value={draft.destination}
            onChange={(destination) => edit({ destination })}
            disabled={mode === "demo"}
            placeholder="City, state"
          />
        </div>

        <label className="form-field">
          <span className="field-label">Departure date and time</span>
          <span className="input-wrap">
            <Clock3 size={18} aria-hidden="true" />
            <input
              type="datetime-local"
              value={draft.departure}
              onChange={(event) => edit({ departure: event.target.value })}
              required
            />
          </span>
          <small>
            Local time · within the next 13 days of available forecasts
          </small>
        </label>

        <label className="form-field">
          <span className="field-label">Load weight</span>
          <span className="input-wrap">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={80000}
              step={1000}
              value={draft.load}
              onChange={(event) => edit({ load: event.target.value })}
              required
            />
            <span className="field-unit">lb</span>
          </span>
          <small>A heavier load changes the wind risk calculation.</small>
        </label>

        <fieldset className="spacing-field">
          <legend className="field-label">Weather checkpoints</legend>
          <p>Show regular checkpoints every</p>
          <div className="spacing-options">
            {([10, 25, 50] as const).map((miles) => (
              <label
                key={miles}
                className={draft.spacing === miles ? "selected" : ""}
              >
                <input
                  type="radio"
                  name="spacing"
                  value={miles}
                  checked={draft.spacing === miles}
                  onChange={() => edit({ spacing: miles })}
                />
                {miles} mi
              </label>
            ))}
          </div>
          <small className="spacing-note">
            Route risk uses the same weather sample points at every setting.
          </small>
        </fieldset>

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <button type="submit" className="primary-button" disabled={busy}>
          <span>
            {busy
              ? "Comparing routes…"
              : mode === "demo"
                ? "Recalculate sample"
                : "Compare routes"}
          </span>
          {busy ? (
            <span className="button-spinner" />
          ) : (
            <ArrowRight size={19} aria-hidden="true" />
          )}
        </button>
        {onCloseMobile && (
          <button
            type="button"
            className="mobile-close-setup"
            onClick={onCloseMobile}
          >
            Back to results
          </button>
        )}
      </form>

      <div className="setup-footnote">
        <RotateCcw size={15} aria-hidden="true" /> Forecasts are estimates.
        Check conditions before departure.
      </div>
    </div>
  );
}
