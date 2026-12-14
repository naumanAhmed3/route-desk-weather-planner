import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  X,
} from "lucide-react";

interface DeparturePickerProps {
  value: string;
  onChange: (value: string) => void;
}

const two = (value: number) => String(value).padStart(2, "0");
const dayKey = (date: Date) =>
  `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
const timeKey = (date: Date) =>
  `${two(date.getHours())}:${two(date.getMinutes())}`;
const localValue = (date: Date) => `${dayKey(date)}T${timeKey(date)}`;

function firstSelectableMinute() {
  const now = new Date();
  now.setSeconds(0, 0);
  now.setMinutes(now.getMinutes() + 1);
  return now;
}

function clampDeparture(value: string, earliest: Date, latest: Date) {
  const proposed = new Date(value);
  if (Number.isNaN(proposed.getTime())) return localValue(earliest);
  if (proposed < earliest) return localValue(earliest);
  if (proposed > latest) return localValue(latest);
  return value;
}

export default function DeparturePicker({
  value,
  onChange,
}: DeparturePickerProps) {
  const [open, setOpen] = useState(false);
  const [today, setToday] = useState(() => firstSelectableMinute());
  const selected = new Date(value);
  const validSelected = Number.isNaN(selected.getTime()) ? today : selected;
  const [shownMonth, setShownMonth] = useState(
    () => new Date(validSelected.getFullYear(), validSelected.getMonth(), 1),
  );
  const dialogRef = useRef<HTMLDivElement>(null);
  const dateButtonRef = useRef<HTMLButtonElement>(null);

  const lastDay = new Date(today.getTime() + 13 * 24 * 60 * 60 * 1000 - 60_000);
  const selectedDay = dayKey(validSelected);
  const firstDay = dayKey(today);
  const finalDay = dayKey(lastDay);
  const previousMonth = new Date(
    shownMonth.getFullYear(),
    shownMonth.getMonth() - 1,
    1,
  );
  const nextMonth = new Date(
    shownMonth.getFullYear(),
    shownMonth.getMonth() + 1,
    1,
  );
  const canGoBack =
    new Date(shownMonth.getFullYear(), shownMonth.getMonth(), 0) >=
    new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const canGoForward = dayKey(nextMonth) <= finalDay;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeCalendar();
      if (event.key !== "Tab" || !dialogRef.current) return;
      const items = Array.from(
        dialogRef.current.querySelectorAll<HTMLButtonElement>(
          "button:not(:disabled)",
        ),
      );
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    (
      dialogRef.current?.querySelector<HTMLButtonElement>(
        ".calendar-day.selected:not(:disabled)",
      ) ??
      dialogRef.current?.querySelector<HTMLButtonElement>(
        ".calendar-day:not(:disabled)",
      )
    )?.focus();
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const closeCalendar = () => {
    setOpen(false);
    window.requestAnimationFrame(() => dateButtonRef.current?.focus());
  };

  const openCalendar = () => {
    const current = firstSelectableMinute();
    setToday(current);
    const inRange =
      validSelected >= current &&
      validSelected <=
        new Date(current.getTime() + 13 * 24 * 60 * 60 * 1000 - 60_000);
    const month = inRange ? validSelected : current;
    setShownMonth(new Date(month.getFullYear(), month.getMonth(), 1));
    setOpen(true);
  };

  const gridStart = new Date(
    shownMonth.getFullYear(),
    shownMonth.getMonth(),
    1 - new Date(shownMonth.getFullYear(), shownMonth.getMonth(), 1).getDay(),
  );
  const days = Array.from(
    { length: 42 },
    (_, index) =>
      new Date(
        gridStart.getFullYear(),
        gridStart.getMonth(),
        gridStart.getDate() + index,
      ),
  );

  return (
    <div className="departure-field">
      <span className="field-label">Departure date and time</span>
      <div className="departure-inputs">
        <button
          type="button"
          className="input-wrap departure-date-button"
          ref={dateButtonRef}
          aria-label="Choose departure date"
          aria-expanded={open}
          onClick={openCalendar}
        >
          <CalendarDays size={18} aria-hidden="true" />
          <span>
            {new Intl.DateTimeFormat(undefined, {
              month: "short",
              day: "numeric",
              year: "numeric",
            }).format(validSelected)}
          </span>
        </button>
        <label className="input-wrap departure-time-wrap">
          <Clock3 size={18} aria-hidden="true" />
          <input
            type="time"
            aria-label="Departure time"
            value={value.slice(11, 16)}
            min={selectedDay === firstDay ? timeKey(today) : undefined}
            max={selectedDay === finalDay ? timeKey(lastDay) : undefined}
            onChange={(event) => {
              if (event.target.value) {
                onChange(
                  clampDeparture(
                    `${selectedDay}T${event.target.value}`,
                    firstSelectableMinute(),
                    new Date(Date.now() + 13 * 24 * 60 * 60 * 1000),
                  ),
                );
              }
            }}
          />
        </label>
      </div>
      <small>Local time · within the next 13 days of available forecasts</small>
      {open &&
        createPortal(
          <div className="calendar-backdrop" onMouseDown={closeCalendar}>
            <div
              className="departure-calendar"
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-label="Choose departure date"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <div className="calendar-header">
                <strong>
                  {new Intl.DateTimeFormat(undefined, {
                    month: "long",
                    year: "numeric",
                  }).format(shownMonth)}
                </strong>
                <div>
                  <button
                    type="button"
                    aria-label="Previous month"
                    disabled={!canGoBack}
                    onClick={() => setShownMonth(previousMonth)}
                  >
                    <ChevronLeft size={19} />
                  </button>
                  <button
                    type="button"
                    aria-label="Next month"
                    disabled={!canGoForward}
                    onClick={() => setShownMonth(nextMonth)}
                  >
                    <ChevronRight size={19} />
                  </button>
                  <button
                    type="button"
                    aria-label="Close calendar"
                    onClick={closeCalendar}
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>
              <div
                className="calendar-grid"
                role="grid"
                aria-label="Departure dates"
              >
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                  (name) => (
                    <span className="calendar-weekday" key={name}>
                      {name}
                    </span>
                  ),
                )}
                {days.map((day) => {
                  const key = dayKey(day);
                  const outsideMonth = day.getMonth() !== shownMonth.getMonth();
                  const unavailable =
                    outsideMonth || key < firstDay || key > finalDay;
                  return (
                    <button
                      type="button"
                      className={`calendar-day${key === selectedDay ? " selected" : ""}`}
                      key={key}
                      disabled={unavailable}
                      aria-label={new Intl.DateTimeFormat(undefined, {
                        weekday: "long",
                        month: "long",
                        day: "numeric",
                        year: "numeric",
                      }).format(day)}
                      aria-current={key === firstDay ? "date" : undefined}
                      aria-pressed={key === selectedDay}
                      onClick={() => {
                        onChange(
                          clampDeparture(
                            `${key}T${value.slice(11, 16) || "09:00"}`,
                            today,
                            lastDay,
                          ),
                        );
                        closeCalendar();
                      }}
                    >
                      {day.getDate()}
                    </button>
                  );
                })}
              </div>
              <p className="calendar-hint">
                Grey dates are outside the 13-day forecast window.
              </p>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
