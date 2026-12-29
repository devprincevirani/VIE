import { stripVTControlCharacters } from "node:util";

/** The person pressed Ctrl+C, or closed the window. */
export class Stopped extends Error {
  override readonly name = "Stopped";
}

export interface TerminalInput extends NodeJS.ReadableStream {
  isTTY?: boolean;
  setRawMode?: (isRaw: boolean) => unknown;
}

/**
 * Asks questions in a Terminal window. All the time the Terminal shows nothing by itself, so a
 * password that someone types too early stays hidden as well.
 */
export class Terminal {
  #typed: string[] = [];
  #hasEnded = false;
  #wake: () => void = () => undefined;

  constructor(
    private readonly input: TerminalInput,
    private readonly output: NodeJS.WritableStream,
  ) {}

  /** Gives false when no person is there to type, such as in a script. */
  open(): boolean {
    if (!this.input.isTTY || !this.input.setRawMode) return false;
    this.input.setRawMode(true);
    this.input.setEncoding("utf8");
    this.input.on("data", this.#onData).on("end", this.#onEnd);
    return true;
  }

  close(): void {
    this.input.off("data", this.#onData).off("end", this.#onEnd).pause();
    this.input.setRawMode?.(false);
  }

  say(text: string): void {
    this.output.write(`${text}\n`);
  }

  async ask(question: string, { isSecret = false } = {}): Promise<string> {
    const show = (text: string): void => {
      if (!isSecret) this.output.write(text);
    };
    this.output.write(`${question}: `);
    const answer: string[] = [];
    for (;;) {
      const key = await this.#nextKey();
      if (key === "\r" || key === "\n") break;
      if (key === CTRL_C || key === CTRL_D) {
        this.output.write("\n");
        throw new Stopped();
      }
      if (key === BACKSPACE || key === "\b") {
        if (answer.pop() !== undefined) show("\b \b");
      } else if (key === CTRL_U) {
        show("\b \b".repeat(answer.length));
        answer.length = 0;
      } else if (key >= " ") {
        answer.push(key);
        show(key);
      }
    }
    this.output.write("\n");
    return answer.join("");
  }

  async #nextKey(): Promise<string> {
    for (;;) {
      const key = this.#typed.shift();
      if (key !== undefined) return key;
      if (this.#hasEnded) return CTRL_D;
      await new Promise<void>((resolve) => {
        this.#wake = resolve;
      });
    }
  }

  readonly #onData = (text: string | Buffer): void => {
    // The arrow keys and such send several characters, which would end up in the password.
    const keys = stripVTControlCharacters(text.toString()).replaceAll("\r\n", "\r");
    this.#typed.push(...Array.from(keys));
    this.#wake();
  };

  readonly #onEnd = (): void => {
    this.#hasEnded = true;
    this.#wake();
  };
}

const CTRL_C = "\u0003";
const CTRL_D = "\u0004";
const CTRL_U = "\u0015";
const BACKSPACE = "\u007F";
