/** Where the queues are. */
export class QueueConnection {
  constructor(
    readonly redisUrl: string,
    readonly prefix = "vie",
  ) {}
}
