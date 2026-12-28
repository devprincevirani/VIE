import { Module } from "@nestjs/common";
import { QueueConnection } from "../../infrastructure/index.js";
import { ImagesRepository } from "./data/images-repository.js";
import { FilesController } from "./http/files.controller.js";
import { ImagesController } from "./http/images.controller.js";
import { CompleteUpload } from "./use-cases/complete-upload.js";
import { CreateImage } from "./use-cases/create-image.js";
import { CreateModelLinks } from "./use-cases/create-model-links.js";
import { DeleteImage } from "./use-cases/delete-image.js";
import { GetImage } from "./use-cases/get-image.js";
import { ProcessingQueue } from "./use-cases/processing-queue.js";
import { SaveUpload } from "./use-cases/save-upload.js";

/** For the HTTP process. */
@Module({
  controllers: [ImagesController, FilesController],
  providers: [
    ImagesRepository,
    CreateImage,
    SaveUpload,
    CompleteUpload,
    GetImage,
    DeleteImage,
    CreateModelLinks,
    {
      provide: ProcessingQueue,
      useFactory: (connection: QueueConnection) => new ProcessingQueue(connection),
      inject: [QueueConnection],
    },
  ],
})
export class ImagesModule {}
