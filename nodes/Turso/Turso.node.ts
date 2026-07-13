import type {
	ICredentialDataDecryptedObject,
	ICredentialsDecrypted,
	ICredentialTestFunctions,
	IDataObject,
	IExecuteFunctions,
	INodeCredentialTestResult,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import {
	parseQueryParameters,
	testTursoConnection,
	tursoExecute,
	type TursoCredentials,
} from './GenericFunctions';

export class Turso implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Turso',
		name: 'turso',
		icon: { light: 'file:turso.svg', dark: 'file:turso.dark.svg' },
		group: ['input'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Execute SQL against Turso / libSQL (SQLite-compatible edge database) over the HTTP pipeline API',
		defaults: {
			name: 'Turso',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'tursoApi',
				required: true,
				testedBy: 'tursoConnectionTest',
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Database',
						value: 'database',
					},
				],
				default: 'database',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: {
					show: {
						resource: ['database'],
					},
				},
				options: [
					{
						name: 'Execute Query',
						value: 'executeQuery',
						description: 'Run arbitrary SQL (SELECT, INSERT, UPDATE, DELETE)',
						action: 'Execute a SQL query',
					},
					{
						name: 'Insert',
						value: 'insert',
						description: 'Insert rows into a table',
						action: 'Insert rows into a table',
					},
					{
						name: 'Select',
						value: 'select',
						description: 'Select rows with optional WHERE clause',
						action: 'Select rows from a table',
					},
				],
				default: 'executeQuery',
			},
			// executeQuery
			{
				displayName: 'Query',
				name: 'query',
				type: 'string',
				default: '',
				required: true,
				placeholder: 'SELECT id, topic, score FROM opportunities WHERE score >= ?',
				description:
					'SQL to execute. Use ? placeholders and set Query Parameters below to prevent injection.',
				typeOptions: {
					editor: 'sqlEditor',
					sqlDialect: 'SQLite',
				},
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['executeQuery'],
					},
				},
			},
			{
				displayName: 'Query Parameters',
				name: 'queryParameters',
				type: 'string',
				default: '',
				placeholder: '[40, "text with, commas"] or 40, plain',
				description:
					'Values mapped to ? placeholders in order. Provide a JSON array (safe for values containing commas) or a comma-separated list.',
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['executeQuery'],
					},
				},
			},
			// insert
			{
				displayName: 'Table',
				name: 'table',
				type: 'string',
				default: '',
				required: true,
				description: 'Name of the table to insert into',
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['insert'],
					},
				},
			},
			{
				displayName: 'Data to Send',
				name: 'dataToSend',
				type: 'options',
				options: [
					{
						name: 'Auto-Map Input Data',
						value: 'autoMapInputData',
					},
					{
						name: 'Define Below',
						value: 'defineBelow',
					},
				],
				default: 'autoMapInputData',
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['insert'],
					},
				},
			},
			{
				displayName: 'Fields to Send',
				name: 'fieldsUi',
				placeholder: 'Add Field',
				type: 'fixedCollection',
				typeOptions: {
					multipleValues: true,
				},
				default: {},
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['insert'],
						dataToSend: ['defineBelow'],
					},
				},
				options: [
					{
						displayName: 'Field',
						name: 'fieldValues',
						values: [
							{
								displayName: 'Column',
								name: 'column',
								type: 'string',
								default: '',
							},
							{
								displayName: 'Value',
								name: 'value',
								type: 'string',
								default: '',
							},
						],
					},
				],
			},
			{
				displayName: 'Inputs to Ignore',
				name: 'inputsToIgnore',
				type: 'string',
				default: '',
				placeholder: 'pairedItem, error',
				description: 'Comma-separated input fields to exclude when auto-mapping',
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['insert'],
						dataToSend: ['autoMapInputData'],
					},
				},
			},
			// select
			{
				displayName: 'Table',
				name: 'table',
				type: 'string',
				default: '',
				required: true,
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['select'],
					},
				},
			},
			{
				displayName: 'Return All',
				name: 'returnAll',
				type: 'boolean',
				default: true,
				description: 'Whether to return all results or only up to a given limit',
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['select'],
					},
				},
			},
			{
				displayName: 'Limit',
				name: 'limit',
				type: 'number',
				typeOptions: {
					minValue: 1,
				},
				default: 50,
				description: 'Max number of results to return',
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['select'],
						returnAll: [false],
					},
				},
			},
			{
				displayName: 'WHERE Clause',
				name: 'where',
				type: 'string',
				default: '',
				placeholder: 'score >= ? AND status = ?',
				description: 'Optional WHERE clause without the WHERE keyword. Use ? for parameters.',
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['select'],
					},
				},
			},
			{
				displayName: 'WHERE Parameters',
				name: 'whereParameters',
				type: 'string',
				default: '',
				placeholder: '[60, "open"]',
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['select'],
					},
				},
			},
			{
				displayName: 'Sort',
				name: 'sort',
				type: 'string',
				default: '',
				placeholder: 'score DESC, created_at DESC',
				displayOptions: {
					show: {
						resource: ['database'],
						operation: ['select'],
					},
				},
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Output Only Result Data',
						name: 'outputOnlyData',
						type: 'boolean',
						default: true,
						description:
							'Whether to output one item per row (true) or include rowsAffected metadata (false)',
					},
				],
			},
		],
	};

	methods = {
		credentialTest: {
			async tursoConnectionTest(
				this: ICredentialTestFunctions,
				credential: ICredentialsDecrypted,
			): Promise<INodeCredentialTestResult> {
				try {
					await testTursoConnection(credential.data as ICredentialDataDecryptedObject);
					return { status: 'OK', message: 'Connection successful!' };
				} catch (error) {
					return {
						status: 'Error',
						message: (error as Error).message || 'Connection failed',
					};
				}
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const operation = this.getNodeParameter('operation', 0) as string;
		const options = this.getNodeParameter('options', 0, {}) as IDataObject;
		const outputOnlyData = options.outputOnlyData !== false;
		const credentials = (await this.getCredentials('tursoApi')) as TursoCredentials;

		if (operation === 'executeQuery') {
			for (let i = 0; i < items.length; i++) {
				try {
					const query = this.getNodeParameter('query', i) as string;
					const rawParams = this.getNodeParameter('queryParameters', i, '') as string;
					const args = parseQueryParameters(
						typeof rawParams === 'number' ? String(rawParams) : rawParams,
					);

					const [result] = await tursoExecute(this, credentials, [{ sql: query, args }]);

					if (result.rows.length > 0) {
						for (const row of result.rows) {
							const meta: IDataObject = {
								rowsAffected: result.rowsAffected,
								lastInsertRowid: result.lastInsertRowid,
							};
							returnData.push({
								json: outputOnlyData ? row : { ...row, ...meta },
								pairedItem: { item: i },
							});
						}
					} else {
						returnData.push({
							json: {
								success: true,
								rowsAffected: result.rowsAffected,
								lastInsertRowid: result.lastInsertRowid,
							},
							pairedItem: { item: i },
						});
					}
				} catch (error) {
					if (this.continueOnFail()) {
						returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
						continue;
					}
					throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
				}
			}
		}

		if (operation === 'insert') {
			const table = this.getNodeParameter('table', 0) as string;
			const dataToSend = this.getNodeParameter('dataToSend', 0) as string;

			for (let i = 0; i < items.length; i++) {
				try {
					const record: IDataObject = {};

					if (dataToSend === 'autoMapInputData') {
						const ignore = ((this.getNodeParameter('inputsToIgnore', i, '') as string) || '')
							.split(',')
							.map((k) => k.trim())
							.filter(Boolean);
						for (const [key, value] of Object.entries(items[i].json)) {
							if (!ignore.includes(key)) record[key] = value;
						}
					} else {
						const fields = this.getNodeParameter('fieldsUi.fieldValues', i, []) as Array<{
							column: string;
							value: string;
						}>;
						for (const field of fields) {
							record[field.column] = field.value;
						}
					}

					const columns = Object.keys(record);
					if (!columns.length) {
						throw new NodeOperationError(this.getNode(), 'No fields to insert', { itemIndex: i });
					}

					const placeholders = columns.map(() => '?').join(', ');
					const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`;
					const args = columns.map((col) => record[col]);

					const [result] = await tursoExecute(this, credentials, [{ sql, args }]);
					returnData.push({
						json: {
							success: true,
							rowsAffected: result.rowsAffected,
							lastInsertRowid: result.lastInsertRowid,
							...record,
						},
						pairedItem: { item: i },
					});
				} catch (error) {
					if (this.continueOnFail()) {
						returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
						continue;
					}
					throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
				}
			}
		}

		if (operation === 'select') {
			const table = this.getNodeParameter('table', 0) as string;
			const returnAll = this.getNodeParameter('returnAll', 0) as boolean;
			const limit = this.getNodeParameter('limit', 0, 50) as number;
			const where = (this.getNodeParameter('where', 0, '') as string).trim();
			const rawWhereParams = this.getNodeParameter('whereParameters', 0, '') as string;
			const sort = (this.getNodeParameter('sort', 0, '') as string).trim();

			let sql = `SELECT * FROM ${table}`;
			const args = parseQueryParameters(
				typeof rawWhereParams === 'number' ? String(rawWhereParams) : rawWhereParams,
			);

			if (where) sql += ` WHERE ${where}`;
			if (sort) sql += ` ORDER BY ${sort}`;
			if (!returnAll) sql += ` LIMIT ${limit}`;

			const [result] = await tursoExecute(this, credentials, [{ sql, args }]);

			for (const row of result.rows) {
				returnData.push({ json: row, pairedItem: { item: 0 } });
			}
		}

		return [returnData];
	}
}
