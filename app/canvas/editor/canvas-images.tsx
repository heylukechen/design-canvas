"use client"

import * as React from "react"
import { createPortal } from "react-dom"

import { BOX_HANDLES, BoxHandles, dragResize, dragRotate } from "./handles"
import { openStep } from "./placed-history"
import { editor } from "./editor-store"
import { type CanvasImage, imageSrc, images } from "./images-store"
import {
  dropTarget,
  hostOf,
  inFlow,
  isLoose,
  placeStyle,
  stateAttrs,
  usePlacedLayer,
} from "./nesting"
import { onFrameRemoved, shapes } from "./shapes-store"
import { tools } from "./tools-store"

/**
 * Images on the canvas. Add one with the Image tool (I), by dropping files on
 * the canvas, or by pasting; drop a file on an image to replace it. Like text
 * elements, each is a real tagged element on the card it landed on (or the
 * canvas): the editor selects, styles and deletes it, and dragging moves it.
 * A selected image gets corner handles to resize — aspect kept, Shift frees
 * it — and the size becomes an ordinary, undoable edit.
 */

const inside = (r: DOMRect, x: number, y: number) =>
  x >= r.left && x <= r.right && y >= r.top && y <= r.bottom

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable || t.matches("input, textarea, select"))

/** Card under a screen point, and the point in canvas px from its top-left. */
// Into the frame, card or canvas under the point, as Figma does.
const placeAt = dropTarget

const elementOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-canvas-image="${CSS.escape(id)}"]`)

const imageFiles = (list: FileList | File[] | null | undefined) =>
  [...(list ?? [])].filter((f) => f.type.startsWith("image/"))

/** Add files at a screen point, selecting the last one added. */
async function addFiles(files: File[], clientX: number, clientY: number) {
  let last: string | null = null
  for (const [i, file] of files.entries()) {
    try {
      // Several at once fan out a little so they don't stack exactly.
      last = await images.addFile(
        file,
        file.name,
        placeAt(clientX + i * 24, clientY + i * 24)
      )
    } catch {
      // Not a decodable image — skip it.
    }
  }
  if (!last) return
  const id = last
  requestAnimationFrame(() => {
    const el = elementOf(id)
    if (el) editor.select(el)
  })
}

/** The Image tool: pick files, placed at the middle of the screen. */
export function pickImage() {
  const input = document.createElement("input")
  input.type = "file"
  input.accept = "image/*"
  input.multiple = true
  input.onchange = () =>
    void addFiles(imageFiles(input.files), innerWidth / 2, innerHeight / 2)
  input.click()
}

/** Pick a file to replace an image's picture, keeping its place and styles. */
export function replaceImage(el: HTMLElement) {
  const id = el.getAttribute("data-canvas-image")
  if (!id) return
  const input = document.createElement("input")
  input.type = "file"
  input.accept = "image/*"
  input.onchange = () => {
    const file = imageFiles(input.files)[0]
    if (file) void images.replace(id, file, file.name).catch(() => undefined)
  }
  input.click()
}

// A frame's images go with it.
onFrameRemoved((parent) => {
  for (const img of images.list.filter((i) => i.parent === parent)) {
    editor.forget(imageSrc(img.id))
    images.remove(img.id)
  }
})

/** Delete an image and forget its edits. */
export function removeImage(el: HTMLElement) {
  const id = el.getAttribute("data-canvas-image")
  if (!id) return false
  editor.select(null)
  editor.forget(imageSrc(id))
  images.remove(id)
  return true
}

/** Set an image's size as one undoable edit, from its size before the gesture. */
export function applyImageSize(
  el: HTMLElement,
  w: number,
  h: number,
  before?: { w: number; h: number }
) {
  const from = before ?? { w: el.offsetWidth, h: el.offsetHeight }
  // Put the starting size back first, so the edit records from → to.
  el.style.setProperty("width", `${from.w}px`)
  el.style.setProperty("height", `${from.h}px`)
  editor.apply(
    { width: `${Math.round(w)}px`, height: `${Math.round(h)}px` },
    {
      control: "img-size",
      label: "Image size",
      from: () => `${Math.round(from.w)} × ${Math.round(from.h)}`,
      to: `${Math.round(w)} × ${Math.round(h)}`,
    },
    [el]
  )
}

export function CanvasImagesLayer() {
  React.useSyncExternalStore(images.subscribe, images.getVersion, () => 0)
  React.useSyncExternalStore(editor.subscribe, editor.getVersion, () => 0)
  React.useSyncExternalStore(tools.subscribe, tools.getVersion, () => 0)
  usePlacedLayer()

  // Drop files on the canvas to add them (on an image, to replace it); paste
  // an image to add it in the middle of the screen. Every file drag on the
  // page is caught, so a drop that misses the canvas — on a panel, say — is
  // ignored instead of the browser opening the file and leaving the canvas.
  const [dragging, setDragging] = React.useState(false)
  React.useEffect(() => {
    const overCanvas = (t: EventTarget | null) =>
      t instanceof Element &&
      !!t.closest("[aria-roledescription=canvas], [data-canvas-free]")
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files")
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e) || !e.dataTransfer) return
      e.preventDefault()
      e.dataTransfer.dropEffect = overCanvas(e.target) ? "copy" : "none"
      setDragging(true)
    }
    const onDragLeave = (e: DragEvent) => {
      // Left the window (no element to go to): the drag is no longer ours.
      if (!e.relatedTarget) setDragging(false)
    }
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      setDragging(false)
      const files = imageFiles(e.dataTransfer?.files)
      if (!overCanvas(e.target) || !files.length) return
      const target = [
        ...document.querySelectorAll<HTMLElement>("[data-canvas-image]"),
      ]
        .reverse()
        .find((el) => inside(el.getBoundingClientRect(), e.clientX, e.clientY))
      const id = target?.getAttribute("data-canvas-image")
      // A file dropped on the selected rectangle, ellipse or frame fills it.
      const sel = editor.live()[0]
      const shapeId =
        !id && editor.live().length === 1
          ? sel?.getAttribute("data-canvas-shape")
          : null
      const shape = shapeId ? shapes.get(shapeId) : undefined
      if (
        shape &&
        ["rect", "ellipse", "frame"].includes(shape.kind) &&
        sel &&
        inside(sel.getBoundingClientRect(), e.clientX, e.clientY)
      )
        void images
          .storeFile(files[0]!, files[0]!.name)
          .then((f) =>
            shapes.update(
              shape.id,
              {
                fillImage: {
                  file: f.id,
                  name: f.name,
                  fit: shape.fillImage?.fit ?? "cover",
                },
              },
              true
            )
          )
          .catch(() => undefined)
      else if (id)
        void images
          .replace(id, files[0]!, files[0]!.name)
          .catch(() => undefined)
      else void addFiles(files, e.clientX, e.clientY)
    }
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return
      const files = imageFiles([...(e.clipboardData?.files ?? [])])
      if (!files.length) return
      e.preventDefault()
      void addFiles(files, innerWidth / 2, innerHeight / 2)
    }
    window.addEventListener("dragenter", onDragOver)
    window.addEventListener("dragover", onDragOver)
    window.addEventListener("dragleave", onDragLeave)
    window.addEventListener("drop", onDrop)
    window.addEventListener("paste", onPaste)
    return () => {
      window.removeEventListener("dragenter", onDragOver)
      window.removeEventListener("dragover", onDragOver)
      window.removeEventListener("dragleave", onDragLeave)
      window.removeEventListener("drop", onDrop)
      window.removeEventListener("paste", onPaste)
    }
  }, [])

  const sel = editor.live()
  const selected =
    editor.enabled &&
    tools.mode === "design" &&
    sel.length === 1 &&
    sel[0]!.hasAttribute("data-canvas-image")
      ? sel[0]!
      : null
  const selectedImage = images.get(
    selected?.getAttribute("data-canvas-image") ?? ""
  )

  return (
    <>
      {images.list.map((img) => {
        const target = hostOf(img)
        if (!target) return null
        const url = images.urls.get(img.id)
        const el = (
          <div
            data-src={imageSrc(img.id)}
            data-layer="Image"
            data-canvas-image={img.id}
            {...stateAttrs(img)}
            role="img"
            aria-label={img.name}
            className="absolute z-[1] bg-muted"
            style={{
              ...placeStyle(img),
              width: img.w,
              height: img.h,
              backgroundImage: url ? `url("${url}")` : undefined,
              backgroundSize: "cover",
              backgroundPosition: "center",
              backgroundRepeat: "no-repeat",
            }}
          />
        )
        return createPortal(
          isLoose(img) ? <div data-canvas-free="">{el}</div> : el,
          target,
          img.id
        )
      })}
      {selected &&
        selectedImage &&
        !selectedImage.locked &&
        tools.designTool !== "scale" && (
          <ImageHandles el={selected} img={selectedImage} />
        )}
      {dragging && (
        <div
          className="pointer-events-none fixed inset-2 z-[48] flex items-start justify-center rounded-lg border-2 border-dashed border-foreground bg-foreground/5 pt-20"
          aria-hidden
        >
          <span className="text-sm font-medium rounded-md bg-background px-3 py-1.5 shadow-md">
            Drop images on the canvas to add them — on an image to replace it
          </span>
        </div>
      )}
    </>
  )
}

/**
 * Corner handles on the selected image, and a rotate handle: proportions are
 * kept (Shift frees them), the size is saved as the image's one edit, and
 * the drag and its edit are a single undo step.
 */
function ImageHandles({ el, img }: { el: HTMLElement; img: CanvasImage }) {
  const corners = BOX_HANDLES.filter((h) => h.hx && h.hy)
  return (
    <BoxHandles
      el={el}
      handles={corners}
      rot={img.rot}
      onRotate={
        inFlow(img)
          ? undefined
          : (e) =>
              dragRotate({
                el,
                rot: img.rot ?? 0,
                press: e,
                apply: (rot, save) =>
                  images.update(img.id, { rot: rot || undefined }, save),
              })
      }
      onStart={(handle, e) => {
        const before = { w: el.offsetWidth, h: el.offsetHeight }
        const release = openStep()
        dragResize({
          el,
          from: { x: img.x, y: img.y, ...before },
          handle,
          press: e,
          rot: img.rot,
          lockRatio: true,
          min: 8,
          apply: ({ x, y, w, h }, save) => {
            if (!save) {
              el.style.setProperty("width", `${w}px`)
              el.style.setProperty("height", `${h}px`)
              images.update(img.id, { x, y }, false)
              return
            }
            editor.batch(() => {
              images.update(img.id, { x, y }, true)
              applyImageSize(el, w, h, before)
              release()
            })
          },
        })
      }}
    />
  )
}
