import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getAllAssets, getCategories } from "@/lib/market/repository";
import type { Asset } from "@/lib/market/types";

import { assetSubtitle } from "./bits";

export function AssetSelect({
  value,
  onChange,
  label,
  filter,
}: {
  value: string;
  onChange: (id: string) => void;
  label: string;
  filter?: (asset: Asset) => boolean;
}) {
  const assets = getAllAssets().filter((a) => (filter ? filter(a) : true));
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-11 w-full bg-card" aria-label={label}>
        <SelectValue placeholder="انتخاب دارایی" />
      </SelectTrigger>
      <SelectContent className="max-h-80">
        {getCategories().map((c) => {
          const items = assets.filter((a) => a.category === c.key);
          if (items.length === 0) return null;
          return (
            <SelectGroup key={c.key}>
              <SelectLabel className="text-xs text-muted-foreground">{c.label}</SelectLabel>
              {items.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                  {a.category === "car" || a.category === "currency"
                    ? ` (${assetSubtitle(a)})`
                    : ""}
                </SelectItem>
              ))}
            </SelectGroup>
          );
        })}
      </SelectContent>
    </Select>
  );
}
