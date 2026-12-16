import { useEffect, useState } from "react";

import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CANVAS_FONTS, type CanvasFont, type CanvasLayer } from "@/lib/canvas/document";

const SELECT_CLASS =
  "h-9 pointer-coarse:h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function isFont(value: string): value is CanvasFont {
  return (CANVAS_FONTS as readonly string[]).includes(value);
}

interface FieldProps {
  readonly id: string;
  readonly label: string;
  readonly children: React.ReactNode;
}

function Field({ id, label, children }: FieldProps) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

/** Número editável: guarda o texto digitado (dá para apagar e digitar) e só confirma/limita ao sair do campo. */
function NumberField({
  id,
  label,
  hint,
  value,
  min,
  max,
  step,
  onCommit,
}: Readonly<{
  id: string;
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onCommit: (value: number) => void;
}>) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = Number(text);
    const next = text.trim() !== "" && Number.isFinite(n) ? Math.round(n) : value;
    const clamped = Math.min(max, Math.max(min, next));
    setText(String(clamped));
    if (clamped !== value) {
      onCommit(clamped);
    }
  };
  return (
    <Field id={id} label={label}>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        step={step}
        min={min}
        max={max}
        value={text}
        aria-describedby={`${id}-hint`}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          // Setas e digitação válida atualizam a prévia na hora; o fora da faixa espera o blur.
          if (e.target.value !== "" && Number.isInteger(n) && n >= min && n <= max) {
            onCommit(n);
          }
        }}
        onBlur={commit}
      />
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {hint}
      </p>
    </Field>
  );
}

/**
 * Campos de uma camada. Posição e tamanho são números (setas do teclado mudam o valor), então tudo se faz sem
 * mouse. O servidor revalida tudo ao salvar; aqui só se impede número vazio ou fora da faixa do contrato.
 */
export function LayerForm({
  layer,
  onChange,
  onRemove,
}: Readonly<{
  layer: CanvasLayer;
  onChange: (next: CanvasLayer) => void;
  onRemove: () => void;
}>) {
  const t = useTranslations("Canvas");
  const id = (name: string) => `layer-${layer.id}-${name}`;

  const num = (name: "x" | "y" | "width" | "height", min: number, max: number, step = 10) => (
    <NumberField
      id={id(name)}
      label={t(`fields.${name}`)}
      hint={t("range", { min, max })}
      value={layer[name]}
      min={min}
      max={max}
      step={step}
      onCommit={(value) => onChange({ ...layer, [name]: value })}
    />
  );

  const color = (name: "color" | "backgroundColor" | "textColor", value: string) => (
    <Field id={id(name)} label={t(`fields.${name}`)}>
      <Input
        id={id(name)}
        type="color"
        className="h-9 w-full p-1"
        value={value}
        onChange={(e) => onChange({ ...layer, [name]: e.target.value.toUpperCase() })}
      />
    </Field>
  );

  return (
    <div className="space-y-3">
      {(layer.type === "text" || layer.type === "price_badge") && (
        <>
          <Field id={id("text")} label={t("fields.text")}>
            <textarea
              id={id("text")}
              className={`${SELECT_CLASS} h-24 py-2`}
              maxLength={layer.type === "text" ? 280 : 40}
              value={layer.text}
              aria-describedby={id("text-hint")}
              onChange={(e) =>
                onChange({
                  ...layer,
                  // Selo é uma linha só (BR-CANV-002); texto vazio o servidor recusa, então não deixamos.
                  text:
                    layer.type === "price_badge"
                      ? e.target.value.replaceAll("\n", " ")
                      : e.target.value,
                })
              }
            />
            <p id={id("text-hint")} className="text-xs text-muted-foreground">
              {t("variablesHint")}
            </p>
          </Field>
          <Field id={id("font")} label={t("fields.fontFamily")}>
            <select
              id={id("font")}
              className={SELECT_CLASS}
              value={layer.fontFamily}
              onChange={(e) =>
                isFont(e.target.value) && onChange({ ...layer, fontFamily: e.target.value })
              }
            >
              {CANVAS_FONTS.map((font) => (
                <option key={font} value={font}>
                  {font}
                </option>
              ))}
            </select>
          </Field>
          <NumberField
            id={id("size")}
            label={t("fields.fontSize")}
            hint={t("range", { min: 8, max: 400 })}
            value={layer.fontSize}
            min={8}
            max={400}
            step={2}
            onCommit={(value) => onChange({ ...layer, fontSize: value })}
          />
          {layer.type === "text" ? (
            color("color", layer.color)
          ) : (
            <>
              {color("textColor", layer.textColor)}
              {color("backgroundColor", layer.backgroundColor)}
            </>
          )}
        </>
      )}
      <div className="grid grid-cols-2 gap-3">
        {num("x", -3840, 3840)}
        {num("y", -3840, 3840)}
        {num("width", 1, 3840)}
        {num("height", 1, 3840)}
      </div>
      <Button type="button" variant="outline" size="sm" onClick={onRemove}>
        {t("removeLayer")}
      </Button>
    </div>
  );
}
