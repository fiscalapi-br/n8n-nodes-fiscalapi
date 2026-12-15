import { NodeConnectionTypes, type INodeType, type INodeTypeDescription } from 'n8n-workflow';
import {
	certificateDescription,
	companyDescription,
	cteDescription,
	difalDescription,
	ibsCbsScreeningDescription,
	nfeDescription,
	nfeMonitorDescription,
	nfseDescription,
	nfseIssuanceDescription,
	producerProfileDescription,
	ruralPropertyDescription,
	simplesNacionalDescription,
	stateRegistrationDescription,
} from './resources';

export class FiscalApi implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'FiscalAPI',
		name: 'fiscalApi',
		icon: { light: 'file:../../icons/fiscalapi.svg', dark: 'file:../../icons/fiscalapi.dark.svg' },
		group: ['input'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Query Brazilian state registrations (IE), CNPJ, tax clearance certificates, NF-e XML, NF-e monitor and rural properties, screen rural producers for IBS/CBS, and issue NFS-e',
		defaults: {
			name: 'FiscalAPI',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'fiscalApiApi',
				required: true,
			},
		],
		requestDefaults: {
			baseURL: 'https://api.fiscalapi.com.br',
			headers: {
				Accept: 'application/json',
				'Content-Type': 'application/json',
			},
			// Some queries (NF-e, SIGEF) can take up to 180 seconds on the server.
			timeout: 200000,
		},
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Certificate',
						value: 'certificate',
						description: 'Tax clearance certificates: state CND, federal CND, CNDT and FGTS CRF',
					},
					{
						name: 'Company',
						value: 'company',
						description: 'Company registration data by CNPJ',
					},
					{
						name: 'CTe',
						value: 'cte',
						description: 'Transport document (CT-e, CT-e OS, GTV-e) XML by access key',
					},
					{
						name: 'DIFAL',
						value: 'difal',
						description: 'Outbound DIFAL (EC 87/2015) per destination state, with the issuer certificate (beta)',
					},
					{
						name: 'IBS/CBS Screening',
						value: 'ibsCbsScreening',
						description: 'IBS/CBS screening of a rural producer by CPF: evidence level from 1 to 4',
					},
					{
						name: 'NFe',
						value: 'nfe',
						description: 'Electronic invoice (NF-e) XML by access key',
					},
					{
						name: 'NFe Monitor',
						value: 'nfeMonitor',
						description:
							'Monitor NF-e by access key: webhook notice when the note is cancelled, denied or gets an event',
					},
					{
						name: 'NFSe',
						value: 'nfse',
						description: 'Service invoice (NFS-e, national standard) by access key',
					},
					{
						name: 'NFSe Issuance',
						value: 'nfseIssuance',
						description:
							'Issue, get, cancel and download national-standard NFS-e with the A1 certificate of your company',
					},
					{
						name: 'Producer Profile',
						value: 'producerProfile',
						description: 'Consolidated rural producer profile',
					},
					{
						name: 'Rural Property',
						value: 'ruralProperty',
						description: 'Rural properties in SIGEF, CNIR, CAR and ONR',
					},
					{
						name: 'Simples Nacional',
						value: 'simplesNacional',
						description: 'Simples Nacional and SIMEI status by CNPJ',
					},
					{
						name: 'State Registration',
						value: 'stateRegistration',
						description: 'State registrations (Inscrição Estadual) in the 27 Brazilian states',
					},
				],
				default: 'stateRegistration',
			},
			...certificateDescription,
			...companyDescription,
			...cteDescription,
			...difalDescription,
			...ibsCbsScreeningDescription,
			...nfeDescription,
			...nfeMonitorDescription,
			...nfseDescription,
			...nfseIssuanceDescription,
			...producerProfileDescription,
			...ruralPropertyDescription,
			...simplesNacionalDescription,
			...stateRegistrationDescription,
		],
	};
}
