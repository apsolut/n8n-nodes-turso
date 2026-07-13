import type { ICredentialType, Icon, INodeProperties } from 'n8n-workflow';

export class TursoApi implements ICredentialType {
	name = 'tursoApi';

	displayName = 'Turso API';

	icon: Icon = {
		light: 'file:../nodes/Turso/turso.svg',
		dark: 'file:../nodes/Turso/turso.dark.svg',
	};

	documentationUrl = 'https://docs.turso.tech/sdk/http/reference';

	properties: INodeProperties[] = [
		{
			displayName: 'Database URL',
			name: 'url',
			type: 'string',
			default: '',
			required: true,
			placeholder: 'libsql://your-db-org.turso.io',
			description:
				'Turso database URL (libsql:// or https://). The node talks to the database over the Hrana HTTP pipeline API — no native driver required.',
		},
		{
			displayName: 'Auth Token',
			name: 'authToken',
			type: 'string',
			typeOptions: {
				password: true,
			},
			default: '',
			required: true,
			description: 'Turso database auth token (turso db tokens create <db>)',
		},
	];
}
