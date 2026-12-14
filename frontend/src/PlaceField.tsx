import { useEffect, useRef, useState } from "react";
import {
  ComboBox,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Text,
} from "react-aria-components";
import { MapPin } from "lucide-react";
import { suggestPlaces } from "./plannerApi";

const suggestionCache = new Map<string, string[]>();

interface PlaceFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder: string;
}

export default function PlaceField({
  label,
  value,
  onChange,
  disabled,
  placeholder,
}: PlaceFieldProps) {
  const [places, setPlaces] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [lookupError, setLookupError] = useState(false);
  const selectedLabel = useRef<string | null>(null);

  useEffect(() => {
    const query = value.trim();
    if (query === selectedLabel.current) {
      setPlaces([]);
      setLoading(false);
      return;
    }
    if (disabled || query.length < 3) {
      setPlaces([]);
      setLoading(false);
      setLookupError(false);
      return;
    }
    const key = query.toLocaleLowerCase();
    const cached = suggestionCache.get(key);
    if (cached) {
      setPlaces(cached);
      setLoading(false);
      setLookupError(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    const timer = window.setTimeout(async () => {
      setLookupError(false);
      try {
        const found = await suggestPlaces(query, controller.signal);
        suggestionCache.set(key, found);
        setPlaces(found);
      } catch {
        if (!controller.signal.aborted) {
          setPlaces([]);
          setLookupError(true);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value, disabled]);

  return (
    <ComboBox
      className="place-field"
      inputValue={value}
      onInputChange={(text) => {
        selectedLabel.current = null;
        onChange(text);
      }}
      onSelectionChange={(key) => {
        if (key !== null) {
          selectedLabel.current = String(key);
          onChange(String(key));
        }
      }}
      items={places.map((place) => ({ id: place, name: place }))}
      allowsCustomValue
      allowsEmptyCollection
      isDisabled={disabled}
      menuTrigger="focus"
    >
      <Label className="field-label">{label}</Label>
      <div className="input-wrap place-input-wrap">
        <MapPin size={18} aria-hidden="true" />
        <Input placeholder={placeholder} autoComplete="off" maxLength={200} />
        {loading && (
          <span className="input-spinner" aria-label="Searching places" />
        )}
      </div>
      <Popover className="place-popover" placement="bottom start" offset={8}>
        <ListBox<{ id: string; name: string }>
          className="place-list"
          renderEmptyState={() => (
            <Text slot="description" className="place-empty">
              {value.trim().length < 3
                ? "Type at least 3 letters to find a US city."
                : loading
                  ? "Finding places…"
                  : lookupError
                    ? "Suggestions are unavailable. Enter a city and state."
                    : "No matching US places. Try a city and state."}
            </Text>
          )}
        >
          {(item) => (
            <ListBoxItem
              id={item.id}
              textValue={item.name}
              className="place-option"
            >
              <MapPin size={16} aria-hidden="true" />
              <span>{item.name}</span>
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </ComboBox>
  );
}
