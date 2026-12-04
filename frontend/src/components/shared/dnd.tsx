import {
  KeyboardSensor, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors,
} from '@dnd-kit/core'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

/** Mouse drags after a small move (so clicks and links still work); touch after a short press (so scrolling still works). */
export function useDragSensors() {
  return useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  )
}

export function Draggable({ id, data, disabled, children }: { id: string; data?: Record<string, unknown>; disabled?: boolean; children: ReactNode }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id, data, disabled })
  return (
    <div ref={setNodeRef} {...listeners} {...attributes}
      className={cn('min-w-0 touch-manipulation', !disabled && 'cursor-grab active:cursor-grabbing', isDragging && 'opacity-30')}>
      {children}
    </div>
  )
}

/** A drop area that lights up while something is dragged over it. */
export function DropZone({ id, disabled, className, children }: { id: string; disabled?: boolean; className?: string; children: ReactNode }) {
  const { setNodeRef, isOver, active } = useDroppable({ id, disabled })
  return (
    <div ref={setNodeRef} className={cn(className, 'transition-colors',
      active && !disabled && 'outline-2 outline-dashed outline-primary/25 -outline-offset-2',
      isOver && !disabled && 'bg-accent/70 outline-primary/70')}>
      {children}
    </div>
  )
}
