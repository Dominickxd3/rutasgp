import { SelectButton } from 'primereact/selectbutton';

import type { MapProvider, MapProviderId } from '../tipos/map-provider.types';

const OPTIONS: Array<{ id: MapProviderId; label: string; title: string }> = [
  { id: 'osm', label: 'Mapa', title: 'OpenStreetMap' },
  { id: 'google', label: 'Google', title: 'Google Maps' },
  { id: 'google-satellite', label: 'Satélite', title: 'Vista satelital de Google Maps' },
];

interface MapProviderSelectorProps {
  value: MapProviderId;
  providers: MapProvider[];
  onChange: (id: MapProviderId) => void;
}

export function MapProviderSelector({ value, providers, onChange }: MapProviderSelectorProps) {
  const options = OPTIONS.map((option) => {
    const provider = providers.find((item) => item.id === option.id);
    return {
      ...option,
      disabled: !provider?.available,
      title: provider?.available ? option.title : provider?.reason ?? 'No disponible por el momento.',
    };
  });

  return (
    <SelectButton
      className="map-provider-selector"
      aria-label="Tipo de mapa"
      value={value}
      options={options}
      optionValue="id"
      optionLabel="label"
      optionDisabled="disabled"
      allowEmpty={false}
      itemTemplate={(option: (typeof options)[number]) => <span title={option.title}>{option.label}</span>}
      onChange={(event) => onChange(event.value as MapProviderId)}
    />
  );
}
