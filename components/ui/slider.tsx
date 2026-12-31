"use client"

import { useId } from "react"
import { Slider as SliderPrimitive } from "@base-ui/react/slider"
import { cn } from "cn"

type SliderProps = Omit<SliderPrimitive.Root.Props<number>, "children" | "className" | "format" | "id"> & {
  label: string
  formatValue: (value: number) => string
  className?: string
}

function Slider({ label, formatValue, className, ...props }: SliderProps) {
  const id = useId()

  return (
    <SliderPrimitive.Root
      id={id}
      data-slot="slider"
      thumbAlignment="edge"
      className={cn("grid grid-cols-[1fr_auto] gap-x-2 text-sm", className)}
      {...props}
    >
      <SliderPrimitive.Label className="font-medium">{label}</SliderPrimitive.Label>
      <SliderPrimitive.Value className="tabular-nums">{(_, [value]) => formatValue(value)}</SliderPrimitive.Value>
      {/* h-11 = area sentuh 44 px, treknya sendiri tetap tipis. */}
      <SliderPrimitive.Control className="col-span-2 flex h-11 cursor-pointer touch-none items-center select-none">
        <SliderPrimitive.Track className="h-1.5 w-full rounded-full bg-[#CBD5E1]">
          <SliderPrimitive.Indicator className="rounded-full bg-[#2B4C7E]" />
          {/* Base UI menamai labelnya `${id}-label`, tapi baru menautkannya setelah hydration. */}
          <SliderPrimitive.Thumb
            aria-labelledby={`${id}-label`}
            getAriaValueText={(_, value) => formatValue(value)}
            className="size-5 rounded-full border-2 border-[#2B4C7E] bg-white has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#2B4C7E]"
          />
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

export { Slider }
