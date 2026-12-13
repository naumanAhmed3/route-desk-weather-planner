import { useEffect, useState } from "react";
import { Autocomplete, CircularProgress, TextField } from "@mui/material";
import { suggestPlaces } from "./plannerApi";

const memory = new Map<string, string[]>();

type Props = {
  label: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
};

export default function CitySearch({ label, value, disabled, onChange }: Props) {
  const [options, setOptions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const query = value.trim();
    if (disabled || query.length < 3) {
      setOptions([]);
      return;
    }
    const key = query.toLocaleLowerCase();
    const saved = memory.get(key);
    if (saved) {
      setOptions(saved);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setBusy(true);
      suggestPlaces(query, controller.signal)
        .then((places) => {
          memory.set(key, places);
          setOptions(places);
        })
        .catch(() => setOptions([]))
        .finally(() => setBusy(false));
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value, disabled]);

  return (
    <Autocomplete
      freeSolo
      options={options}
      inputValue={value}
      filterOptions={(items) => items}
      loading={busy}
      disabled={disabled}
      noOptionsText="No matching US places"
      onInputChange={(_event, text, reason) => {
        if (reason === "input" || reason === "clear") onChange(text);
      }}
      onChange={(_event, place) => {
        if (typeof place === "string") onChange(place);
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          required
          InputLabelProps={{ shrink: true }}
          placeholder="City, state"
          inputProps={{ ...params.inputProps, maxLength: 200 }}
          InputProps={{
            ...params.InputProps,
            endAdornment: <>{busy ? <CircularProgress size={16} /> : null}{params.InputProps.endAdornment}</>,
          }}
        />
      )}
    />
  );
}
