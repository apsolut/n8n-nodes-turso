import type {
	ICredentialDataDecryptedObject,
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
} from 'n8n-workflow';

/**
 * Zero-dependency transport for Turso / libSQL over the Hrana HTTP pipeline API
 * (POST <https-url>/v2/pipeline). Protocol verified live against Turso Cloud:
 * typed args, cell decoding, affected_row_count and last_insert_rowid.
 */

export type TursoCredentials = {
	url: string;
	authToken: string;
};

type PipelineArg =
	| { type: 'null' }
	| { type: 'integer'; value: string }
	| { type: 'float'; value: number }
	| { type: 'text'; value: string };

type PipelineCell = { type: string; value?: unknown } | null;

export type TursoResult = {
	columns: string[];
	rows: IDataObject[];
	rowsAffected: number;
	lastInsertRowid?: number;
};

export function toHttpUrl(url: string): string {
	const trimmed = (url ?? '').trim().replace(/\/$/, '');
	if (!trimmed) throw new Error('Database URL is required');
	return trimmed.replace(/^libsql:\/\//, 'https://').replace(/^http:\/\//, 'https://');
}

export function toPipelineArg(value: unknown): PipelineArg {
	if (value === null || value === undefined) return { type: 'null' };
	if (typeof value === 'boolean') return { type: 'integer', value: value ? '1' : '0' };
	if (typeof value === 'number') {
		return Number.isInteger(value)
			? { type: 'integer', value: String(value) }
			: { type: 'float', value };
	}
	return { type: 'text', value: String(value) };
}

export function fromPipelineCell(cell: PipelineCell): string | number | null {
	if (!cell || cell.type === 'null') return null;
	if (cell.type === 'integer') return Number(cell.value);
	if (cell.type === 'float') {
		return typeof cell.value === 'number' ? cell.value : Number(cell.value);
	}
	// text + blob (base64) pass through as strings
	return String(cell.value ?? '');
}

type RawExecuteResult = {
	cols: Array<{ name: string | null }>;
	rows: PipelineCell[][];
	affected_row_count: number;
	last_insert_rowid?: string | null;
};

function decodeExecuteResult(result: RawExecuteResult): TursoResult {
	const columns = (result.cols ?? []).map((c, i) => c.name ?? `col_${i}`);
	const rows = (result.rows ?? []).map((row) => {
		const item: IDataObject = {};
		for (let i = 0; i < columns.length; i++) {
			item[columns[i]] = fromPipelineCell(row[i]);
		}
		return item;
	});
	return {
		columns,
		rows,
		rowsAffected: result.affected_row_count ?? 0,
		lastInsertRowid:
			result.last_insert_rowid !== undefined && result.last_insert_rowid !== null
				? Number(result.last_insert_rowid)
				: undefined,
	};
}

export type Statement = { sql: string; args?: unknown[] };

function buildPipelineBody(statements: Statement[]): IDataObject {
	return {
		requests: [
			...statements.map((s) => ({
				type: 'execute',
				stmt: {
					sql: s.sql,
					...(s.args && s.args.length ? { args: s.args.map(toPipelineArg) } : {}),
				},
			})),
			{ type: 'close' },
		],
	};
}

type PipelineResponse = {
	results: Array<{
		type: 'ok' | 'error';
		response?: { type: string; result: RawExecuteResult };
		error?: { message?: string };
	}>;
};

function decodePipelineResponse(body: PipelineResponse, statementCount: number): TursoResult[] {
	const out: TursoResult[] = [];
	const results = body.results ?? [];
	for (let i = 0; i < statementCount; i++) {
		const r = results[i];
		if (!r) throw new Error(`Pipeline returned no result for statement ${i + 1}`);
		if (r.type === 'error') {
			throw new Error(r.error?.message ?? `Statement ${i + 1} failed`);
		}
		out.push(decodeExecuteResult(r.response!.result));
	}
	return out;
}

/** Execute statements in one pipeline round trip using n8n's HTTP helper. */
export async function tursoExecute(
	context: IExecuteFunctions,
	credentials: TursoCredentials,
	statements: Statement[],
): Promise<TursoResult[]> {
	const options: IHttpRequestOptions = {
		method: 'POST',
		url: `${toHttpUrl(credentials.url)}/v2/pipeline`,
		headers: {
			Authorization: `Bearer ${credentials.authToken}`,
			'Content-Type': 'application/json',
		},
		body: buildPipelineBody(statements),
		json: true,
	};
	const body = (await context.helpers.httpRequest(options)) as PipelineResponse;
	return decodePipelineResponse(body, statements.length);
}

/** Credential test — plain fetch, no n8n execute context available here. */
export async function testTursoConnection(
	credentials: ICredentialDataDecryptedObject,
): Promise<void> {
	const creds = credentials as TursoCredentials;
	const response = await fetch(`${toHttpUrl(creds.url)}/v2/pipeline`, {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${creds.authToken}`,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify(buildPipelineBody([{ sql: 'SELECT 1' }])),
	});
	const body = (await response.json()) as PipelineResponse;
	if (!response.ok) {
		throw new Error(`Connection failed (HTTP ${response.status})`);
	}
	decodePipelineResponse(body, 1);
}

/**
 * Parse the Query Parameters field. Accepts a JSON array ("[1, \"a, b\"]" — safe for
 * values containing commas) or a comma-separated list ("40, open") for convenience.
 */
export function parseQueryParameters(raw: string): Array<string | number | boolean | null> {
	const trimmed = (raw ?? '').trim();
	if (!trimmed) return [];
	if (trimmed.startsWith('[')) {
		const parsed: unknown = JSON.parse(trimmed);
		if (!Array.isArray(parsed)) throw new Error('Query Parameters JSON must be an array');
		return parsed as Array<string | number | boolean | null>;
	}
	return trimmed
		.split(',')
		.map((entry) => entry.trim())
		.filter((entry) => entry.length > 0)
		.map((entry) => {
			if (entry === 'null') return null;
			if (entry === 'true') return true;
			if (entry === 'false') return false;
			const asNumber = Number(entry);
			if (!Number.isNaN(asNumber) && entry !== '') return asNumber;
			return entry;
		});
}
