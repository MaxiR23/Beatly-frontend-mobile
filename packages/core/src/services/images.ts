// INFO: the images service: the dominant colors of pictures by their url (POST /images/colors, images.md), 1 to 50 urls in one request, answered in the order sent.
import { imageColorsResultSchema, type ImageColorsResult } from "../domain/image.ts";
import type { HttpClient } from "../http/client.ts";
import type { HttpOutcome } from "../http/outcome.ts";

export interface ImagesService {
  getColors(urls: readonly string[]): Promise<HttpOutcome<ImageColorsResult>>;
}

export function createImagesService(client: HttpClient): ImagesService {
  return {
    getColors: (urls) =>
      client.request({
        method: "POST",
        path: "/images/colors",
        body: { images: urls },
        schema: imageColorsResultSchema,
      }),
  };
}
