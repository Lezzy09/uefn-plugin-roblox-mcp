import { PROTOCOL } from "./config";
import { getPlaceInfo, isRecord } from "./context";
import { MethodHandler } from "./methods";
import { encodeJson } from "./values";

const HttpService = game.GetService("HttpService");

const INITIAL_BACKOFF = 1;
const MAX_BACKOFF = 10;

function sanitizeAscii(text: string): string {
	const [clean] = string.gsub(text, "[^\x20-\x7E]", "?");
	return clean;
}

export class StudioLink {
	private readonly url: string;
	private readonly token: string;
	private readonly methods: Record<string, MethodHandler>;
	private readonly sessionId: string;

	private stopped = false;
	private client: WebStreamClient | undefined;
	private connections: Array<RBXScriptConnection> = [];
	private reconnectThread: thread | undefined;
	private backoff = INITIAL_BACKOFF;
	private welcomed = false;
	private generation = 0;

	constructor(port: number, token: string, methods: Record<string, MethodHandler>) {
		this.url = `ws://127.0.0.1:${port}/studio`;
		this.token = token;
		this.methods = methods;
		this.sessionId = HttpService.GenerateGUID(false);
	}

	public start(): void {
		if (this.stopped) {
			return;
		}
		this.connect();
	}

	public stop(): void {
		this.stopped = true;
		this.cancelReconnect();
		this.teardownClient();
	}

	private cancelReconnect(): void {
		if (this.reconnectThread !== undefined) {
			const pending = this.reconnectThread;
			this.reconnectThread = undefined;
			pcall(() => task.cancel(pending));
		}
	}

	private teardownClient(): void {
		this.generation += 1;
		this.welcomed = false;
		for (const conn of this.connections) {
			pcall(() => conn.Disconnect());
		}
		this.connections.clear();
		if (this.client !== undefined) {
			const oldClient = this.client;
			this.client = undefined;
			// Studio allows at most four WebStreamClients at once; always close old ones.
			pcall(() => oldClient.Close());
		}
	}

	private scheduleReconnect(): void {
		if (this.stopped || this.reconnectThread !== undefined) {
			return;
		}
		const delaySeconds = this.backoff;
		this.backoff = math.min(this.backoff * 2, MAX_BACKOFF);
		this.reconnectThread = task.delay(delaySeconds, () => {
			this.reconnectThread = undefined;
			if (!this.stopped) {
				this.connect();
			}
		});
	}

	private connect(): void {
		if (this.stopped) {
			return;
		}
		this.cancelReconnect();
		this.teardownClient();
		const gen = this.generation;

		const [ok, clientOrErr] = pcall(() =>
			HttpService.CreateWebStreamClient(Enum.WebStreamClientType.WebSocket, {
				Url: this.url,
				Headers: {
					Authorization: `Bearer ${this.token}`,
				},
			}),
		);
		if (!ok) {
			this.scheduleReconnect();
			return;
		}

		const client = clientOrErr;
		this.client = client;
		let helloSent = false;

		const sendHello = () => {
			if (helloSent || this.stopped || gen !== this.generation || this.client !== client) {
				return;
			}
			helloSent = true;
			const info = getPlaceInfo();
			const [encOk, encoded] = encodeJson({
				type: "hello",
				protocol: PROTOCOL,
				plugin_version: info.plugin_version,
				session: this.sessionId,
				context: info.context,
				place_name: info.place_name,
				place_id: info.place_id,
				game_id: info.game_id,
			});
			if (encOk) {
				pcall(() => client.Send(encoded));
			}
		};

		const onDisconnect = () => {
			if (this.stopped || gen !== this.generation) {
				return;
			}
			this.teardownClient();
			this.scheduleReconnect();
		};

		this.connections.push(
			client.Opened.Connect(() => {
				sendHello();
			}),
		);
		this.connections.push(
			client.MessageReceived.Connect((rawMessage: string) => {
				if (this.stopped || gen !== this.generation || this.client !== client) {
					return;
				}
				this.handleMessage(client, gen, rawMessage);
			}),
		);
		this.connections.push(
			client.Error.Connect((_statusCode: number, _errorMessage: string) => {
				onDisconnect();
			}),
		);
		this.connections.push(
			client.Closed.Connect(() => {
				onDisconnect();
			}),
		);

		const state = client.ConnectionState;
		if (state === Enum.WebStreamClientState.Open) {
			sendHello();
		} else if (state === Enum.WebStreamClientState.Error || state === Enum.WebStreamClientState.Closed) {
			onDisconnect();
		}
	}

	private sendResponse(client: WebStreamClient, id: string, payload: Record<string, unknown>): void {
		const [ok, encoded] = encodeJson(payload);
		if (ok) {
			pcall(() => client.Send(encoded));
			return;
		}
		const fallbackMsg = `Reply could not be encoded as JSON (possible invalid UTF-8 string): ${sanitizeAscii(encoded)}`;
		const [fallbackOk, fallbackJson] = encodeJson({
			type: "response",
			id,
			ok: false,
			error: fallbackMsg,
		});
		if (fallbackOk) {
			pcall(() => client.Send(fallbackJson));
		}
	}

	private handleMessage(client: WebStreamClient, gen: number, rawMessage: string): void {
		const [decodeOk, parsed] = pcall(() => HttpService.JSONDecode(rawMessage));
		if (!decodeOk || !isRecord(parsed)) {
			return;
		}

		const msgType = parsed["type"];
		if (msgType === "welcome") {
			if (parsed["protocol"] === PROTOCOL) {
				this.welcomed = true;
				this.backoff = INITIAL_BACKOFF;
			} else {
				this.teardownClient();
				this.scheduleReconnect();
			}
			return;
		}

		if (msgType !== "request") {
			return;
		}

		const id = parsed["id"];
		if (!typeIs(id, "string")) {
			return;
		}

		const method = parsed["method"];
		const rawParams = parsed["params"];

		task.spawn(() => {
			let answered = false;
			const replyOnce = (payload: Record<string, unknown>) => {
				if (answered) {
					return;
				}
				answered = true;
				if (this.stopped || gen !== this.generation || this.client !== client) {
					return;
				}
				this.sendResponse(client, id, payload);
			};

			if (!this.welcomed) {
				replyOnce({
					type: "response",
					id,
					ok: false,
					error: "Handshake not completed (waiting for welcome).",
				});
				return;
			}

			if (!typeIs(method, "string")) {
				replyOnce({
					type: "response",
					id,
					ok: false,
					error: `Missing or invalid "method" field.`,
				});
				return;
			}

			const handler = this.methods[method];
			if (handler === undefined) {
				replyOnce({
					type: "response",
					id,
					ok: false,
					error: `Unknown method "${method}".`,
				});
				return;
			}

			let paramsObj: Record<string, unknown>;
			if (rawParams === undefined) {
				paramsObj = {};
			} else if (isRecord(rawParams)) {
				paramsObj = rawParams;
			} else {
				replyOnce({
					type: "response",
					id,
					ok: false,
					error: `Expected "params" to be a JSON object, got ${typeOf(rawParams)}.`,
				});
				return;
			}

			const [ok, resultOrErr] = pcall(() => handler(paramsObj));
			if (ok) {
				replyOnce({
					type: "response",
					id,
					ok: true,
					result: resultOrErr,
				});
			} else {
				replyOnce({
					type: "response",
					id,
					ok: false,
					error: tostring(resultOrErr),
				});
			}
		});
	}
}
