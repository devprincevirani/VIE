/** The part of libheif that VIE uses. The library's own types do not describe these results. */
declare module "libheif-js/wasm-bundle.js" {
  interface Handle {
    /** Where the object is in the memory of the WebAssembly module. */
    $$: { ptr: number };
    /** Only on an error, which libheif returns instead of the object. */
    code?: unknown;
  }
  interface Channel {
    width: number;
    height: number;
    /** Bytes from one row to the next. */
    stride: number;
    data: Uint8Array;
  }

  const libheif: {
    HEAPU8: Uint8Array;
    _malloc(size: number): number;
    _free(pointer: number): void;
    heif_colorspace: { heif_colorspace_RGB: unknown };
    heif_chroma: { heif_chroma_interleaved_RGBA: unknown };
    heif_context_alloc(): Handle;
    heif_context_free(context: Handle): void;
    heif_context_read_from_memory(context: Handle, file: Uint8Array): void;
    heif_js_context_get_primary_image_handle(context: Handle): Handle | undefined;
    heif_image_handle_get_width(handle: Handle): number;
    heif_image_handle_get_height(handle: Handle): number;
    heif_image_handle_release(handle: Handle): void;
    _heif_image_handle_get_raw_color_profile_size(handle: number): number;
    _heif_image_handle_get_raw_color_profile(error: number, handle: number, output: number): void;
    heif_js_decode_image2(
      handle: Handle,
      colorspace: unknown,
      chroma: unknown,
    ): { code?: unknown; image: Handle; channels: [Channel] } | undefined;
    heif_image_release(image: Handle): void;
  };
  export default libheif;
}
