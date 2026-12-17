import {
	NodeOperationError,
	type DeclarativeRestApiSettings,
	type IDataObject,
	type IExecutePaginationFunctions,
	type IExecuteSingleFunctions,
	type IHttpRequestOptions,
	type INodeExecutionData,
} from 'n8n-workflow';

/**
 * Adds the selected document (cpf, cnpj or ie) as a query string parameter.
 */
export async function sendDocument(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const documentType = this.getNodeParameter('documentType') as string;
	const document = String(this.getNodeParameter('document') ?? '').trim();
	if (!document) {
		throw new NodeOperationError(this.getNode(), 'The document number is required');
	}
	requestOptions.qs = { ...((requestOptions.qs as IDataObject) ?? {}), [documentType]: document };
	return requestOptions;
}

/**
 * Reads the A1 certificate and its password. The certificate can come from a
 * binary property of the input item or from a Base64 string.
 */
async function readCertificate(
	context: IExecuteSingleFunctions,
): Promise<{ certificado: string; senha: string }> {
	const source = context.getNodeParameter('certificateSource') as string;
	let certificate: string;
	if (source === 'binary') {
		const binaryPropertyName = context.getNodeParameter('binaryPropertyName') as string;
		context.helpers.assertBinaryData(binaryPropertyName);
		const buffer = await context.helpers.getBinaryDataBuffer(binaryPropertyName);
		certificate = buffer.toString('base64');
	} else {
		certificate = String(context.getNodeParameter('certificateBase64') ?? '').replace(/\s+/g, '');
	}
	if (!certificate) {
		throw new NodeOperationError(context.getNode(), 'The A1 certificate is required');
	}

	return {
		certificado: certificate,
		senha: context.getNodeParameter('certificatePassword') as string,
	};
}

/**
 * Reads the access key and the A1 certificate shared by the XML requests.
 */
async function readKeyAndCertificate(
	context: IExecuteSingleFunctions,
	alphanumericKey = false,
): Promise<{ chave: string; certificado: string; senha: string }> {
	const rawKey = String(context.getNodeParameter('accessKey') ?? '');
	// CT-e keys may carry an alphanumeric CNPJ; NF-e keys are digits only.
	const accessKey = alphanumericKey
		? rawKey.replace(/[^0-9A-Za-z]/g, '').toUpperCase()
		: rawKey.replace(/\D/g, '');
	if (accessKey.length !== 44) {
		throw new NodeOperationError(
			context.getNode(),
			alphanumericKey
				? 'The access key must have 44 characters'
				: 'The access key must have 44 digits',
		);
	}

	return { chave: accessKey, ...(await readCertificate(context)) };
}

/**
 * Builds the JSON body of the NF-e XML request.
 */
export async function sendNfeBody(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	requestOptions.body = {
		...(await readKeyAndCertificate(this)),
		manifestar: this.getNodeParameter('manifest', true) as boolean,
	};
	return requestOptions;
}

/**
 * Builds the JSON body of the CT-e XML request (no acknowledgment option).
 */
export async function sendCteBody(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	requestOptions.body = await readKeyAndCertificate(this, true);
	return requestOptions;
}

/**
 * Builds the JSON body of the outbound DIFAL request: the issuer's A1
 * certificate, the month (YYYY-MM) and, optionally, the destination states.
 */
export async function sendDifalBody(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const competence = String(this.getNodeParameter('competence') ?? '').trim();
	if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(competence)) {
		throw new NodeOperationError(this.getNode(), 'The month must be in the YYYY-MM format', {
			description: 'Example: 2026-10',
		});
	}
	const states = (this.getNodeParameter('states', []) as string[]) ?? [];
	const body: IDataObject = { ...(await readCertificate(this)), competencia: competence };
	if (states.length > 0) {
		body.ufs = states;
	}
	requestOptions.body = body;
	return requestOptions;
}

/**
 * Builds the JSON body of the IBS/CBS screening of a rural producer: the CPF
 * (in the body, never in the URL), the purpose and, optionally, the name and
 * the producer declaration (JSON object with the API field names).
 */
export async function sendIbsCbsScreeningBody(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const cpf = String(this.getNodeParameter('cpf') ?? '').replace(/\D/g, '');
	if (!cpf) {
		throw new NodeOperationError(this.getNode(), 'The CPF is required');
	}
	const body: IDataObject = { cpf, finalidade: this.getNodeParameter('purpose') as string };
	const extra = this.getNodeParameter('additionalFields', {}) as IDataObject;
	const name = String(extra.nome ?? '').trim();
	if (name) body.nome = name;
	const raw = extra.declaracao as unknown;
	if (raw !== undefined && raw !== '') {
		let declaration: unknown = raw;
		if (typeof raw === 'string') {
			try {
				declaration = JSON.parse(raw);
			} catch {
				throw new NodeOperationError(this.getNode(), 'The producer declaration must be valid JSON');
			}
		}
		if (!declaration || typeof declaration !== 'object' || Array.isArray(declaration)) {
			throw new NodeOperationError(this.getNode(), 'The producer declaration must be a JSON object');
		}
		body.declaracao = declaration as IDataObject;
	}
	requestOptions.body = body;
	return requestOptions;
}

const MONITOR_MAX_KEYS = 1000;

/**
 * Reads the list of NF-e keys of the monitor: a string with keys separated by
 * commas, spaces or new lines, or an array (from an expression).
 */
function readMonitorKeys(context: IExecuteSingleFunctions): string[] {
	const raw = context.getNodeParameter('accessKeys') as unknown;
	const parts = Array.isArray(raw) ? raw.map((k) => String(k)) : String(raw ?? '').split(/[\s,;]+/);
	const keys = parts.map((k) => k.replace(/\D/g, '')).filter((k) => k.length > 0);
	if (keys.length === 0) {
		throw new NodeOperationError(context.getNode(), 'At least one access key is required');
	}
	if (keys.length > MONITOR_MAX_KEYS) {
		throw new NodeOperationError(
			context.getNode(),
			`Send at most ${MONITOR_MAX_KEYS} access keys per call`,
			{ description: 'Split the list with the Loop Over Items node' },
		);
	}
	return keys;
}

/**
 * Builds the JSON body of the monitor registration: the keys, the status the
 * user already knows and the monitoring period in days.
 */
export async function sendMonitorAddBody(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const knownStatus = this.getNodeParameter('knownStatus', 'autorizada') as string;
	const days = Number(this.getNodeParameter('monitoringDays', 180));
	if (!Number.isInteger(days) || days < 1 || days > 180) {
		throw new NodeOperationError(this.getNode(), 'Monitoring Days must be a whole number from 1 to 180');
	}
	requestOptions.body = {
		chaves: readMonitorKeys(this).map((chave) => ({ chave, status_conhecido: knownStatus })),
		prazo_dias: days,
	};
	return requestOptions;
}

/**
 * Builds the JSON body of the monitor removal.
 */
export async function sendMonitorRemoveBody(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	requestOptions.body = { chaves: readMonitorKeys(this) };
	return requestOptions;
}

/**
 * Appends the access key to the URL of the monitored key detail.
 */
export async function sendMonitorKeyInPath(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const accessKey = String(this.getNodeParameter('accessKey') ?? '').replace(/\D/g, '');
	if (accessKey.length !== 44) {
		throw new NodeOperationError(this.getNode(), 'The access key must have 44 digits');
	}
	requestOptions.url = `${requestOptions.url}/${accessKey}`;
	return requestOptions;
}

/**
 * Follows `proximo_cursor` of the monitor listing and returns one item per
 * monitored key, up to the limit (or all of them with Return All).
 */
export async function paginateMonitoredKeys(
	this: IExecutePaginationFunctions,
	requestData: DeclarativeRestApiSettings.ResultOptions,
): Promise<INodeExecutionData[]> {
	const returnAll = this.getNodeParameter('returnAll', false) as boolean;
	const limit = returnAll ? Infinity : Number(this.getNodeParameter('limit', 50));
	const items: INodeExecutionData[] = [];
	const baseQs = { ...((requestData.options.qs as IDataObject) ?? {}) };
	let cursor: string | undefined;
	do {
		const pageSize = Math.min(MONITOR_MAX_KEYS, Math.max(1, limit - items.length));
		requestData.options.qs = { ...baseQs, limite: pageSize, ...(cursor ? { cursor } : {}) };
		const [page] = await this.makeRoutingRequest(requestData);
		const body = (page?.json ?? {}) as IDataObject;
		for (const item of (body.itens as IDataObject[] | undefined) ?? []) {
			if (items.length >= limit) break;
			items.push({ json: item });
		}
		cursor = typeof body.proximo_cursor === 'string' && body.proximo_cursor ? body.proximo_cursor : undefined;
	} while (cursor && items.length < limit);
	return items;
}

const NFSE_MAX_PAGE = 100;

/**
 * Replaces `{id}` in the URL with the issued NFS-e ID (a UUID returned by Issue).
 */
export async function sendIssuedNfseIdInPath(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const id = String(this.getNodeParameter('invoiceId') ?? '').trim();
	if (!id) {
		throw new NodeOperationError(this.getNode(), 'The invoice ID is required', {
			description: 'Use the "id" returned by Issue or Get Many',
		});
	}
	requestOptions.url = String(requestOptions.url).replace('{id}', encodeURIComponent(id));
	return requestOptions;
}

/**
 * Builds the JSON body of the NFS-e issuance: the invoice data (JSON) plus the
 * company ID, the environment, the reference and the preset.
 */
export async function sendNfseIssueBody(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const raw = this.getNodeParameter('invoiceData') as unknown;
	let data: IDataObject;
	try {
		data = (typeof raw === 'string' ? JSON.parse(raw) : raw) as IDataObject;
	} catch {
		throw new NodeOperationError(this.getNode(), 'Invoice Data must be valid JSON');
	}
	if (!data || typeof data !== 'object' || Array.isArray(data)) {
		throw new NodeOperationError(this.getNode(), 'Invoice Data must be a JSON object', {
			description: 'With competencia, tomador, servico and valores',
		});
	}
	const companyId = String(this.getNodeParameter('companyId') ?? '').trim();
	if (!companyId) {
		throw new NodeOperationError(this.getNode(), 'The company ID is required');
	}
	const environment = this.getNodeParameter('environment') as string;
	const reference = String(this.getNodeParameter('reference', '') ?? '').trim();
	if (environment === 'producao' && !reference) {
		throw new NodeOperationError(this.getNode(), 'Reference is required in production', {
			description: 'Use your order or sale ID: the same reference never becomes two invoices',
		});
	}
	const preset = this.getNodeParameter('preset', '') as string;
	const body: IDataObject = { ...data, empresa_id: companyId, ambiente: environment };
	if (reference) body.referencia = reference;
	if (preset) body.preset = preset;
	requestOptions.body = body;
	return requestOptions;
}

/**
 * Builds the JSON body of the NFS-e cancellation.
 */
export async function sendNfseCancelBody(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const justification = String(this.getNodeParameter('justification') ?? '').trim();
	if (justification.length < 15 || justification.length > 255) {
		throw new NodeOperationError(this.getNode(), 'The justification must have 15 to 255 characters');
	}
	requestOptions.body = {
		motivo: Number(this.getNodeParameter('cancelReason')),
		justificativa: justification,
	};
	return requestOptions;
}

/**
 * Runs after n8n's built-in `binaryData` step: names the XML or PDF file, sets
 * its MIME type and leaves a small JSON with the invoice ID.
 */
export async function nameIssuedNfseFile(
	this: IExecuteSingleFunctions,
	items: INodeExecutionData[],
): Promise<INodeExecutionData[]> {
	const isPdf = (this.getNodeParameter('operation') as string) === 'getPdf';
	const id = String(this.getNodeParameter('invoiceId') ?? '').trim();
	const fileName = isPdf ? `danfse-${id}.pdf` : `nfse-${id}.xml`;
	return items.map((item) => {
		for (const file of Object.values(item.binary ?? {})) {
			file.fileName = fileName;
			file.fileExtension = isPdf ? 'pdf' : 'xml';
			file.mimeType = isPdf ? 'application/pdf' : 'application/xml';
		}
		return { ...item, json: { id, fileName } };
	});
}

/**
 * Follows the `proximo` cursor of the issued NFS-e listing and returns one item
 * per invoice, up to the limit (or all of them with Return All).
 */
export async function paginateIssuedNfse(
	this: IExecutePaginationFunctions,
	requestData: DeclarativeRestApiSettings.ResultOptions,
): Promise<INodeExecutionData[]> {
	const returnAll = this.getNodeParameter('returnAll', false) as boolean;
	const limit = returnAll ? Infinity : Number(this.getNodeParameter('limit', 50));
	const items: INodeExecutionData[] = [];
	const baseQs = { ...((requestData.options.qs as IDataObject) ?? {}) };
	let cursor: string | undefined;
	do {
		const pageSize = Math.min(NFSE_MAX_PAGE, Math.max(1, limit - items.length));
		requestData.options.qs = { ...baseQs, limite: pageSize, ...(cursor ? { cursor } : {}) };
		const [page] = await this.makeRoutingRequest(requestData);
		const body = (page?.json ?? {}) as IDataObject;
		for (const item of (body.itens as IDataObject[] | undefined) ?? []) {
			if (items.length >= limit) break;
			items.push({ json: item });
		}
		cursor = typeof body.proximo === 'string' && body.proximo ? body.proximo : undefined;
	} while (cursor && items.length < limit);
	return items;
}

// ---------------------------------------------------------------- CAR e ONR

const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;

function readNumber(context: IExecuteSingleFunctions, name: string, label: string): number {
	const value = context.getNodeParameter(name) as number | string;
	const parsed = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
	if (value === '' || !Number.isFinite(parsed)) {
		throw new NodeOperationError(context.getNode(), `${label} must be a number`);
	}
	return parsed;
}

/** Radius in whole meters within [min, 5000]; an expression can bypass the field's minValue. */
function readRadius(context: IExecuteSingleFunctions, min: number): number {
	const value = Number(context.getNodeParameter('radius', 500));
	if (!Number.isInteger(value) || value < min || value > 5000) {
		throw new NodeOperationError(
			context.getNode(),
			`The radius must be a whole number of meters from ${min} to 5,000`,
		);
	}
	return value;
}

function readText(context: IExecuteSingleFunctions, name: string, label: string): string {
	const text = String(context.getNodeParameter(name, '') ?? '').trim();
	if (!text) {
		throw new NodeOperationError(context.getNode(), `${label} is required`);
	}
	return text;
}

function mergeQuery(requestOptions: IHttpRequestOptions, query: IDataObject): void {
	requestOptions.qs = { ...((requestOptions.qs as IDataObject) ?? {}), ...query };
}

/**
 * Sends the CAR registration code (`codigo`) as a query string parameter.
 */
export async function sendCarCode(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	mergeQuery(requestOptions, { codigo: readText(this, 'carCode', 'The CAR code') });
	return requestOptions;
}

/**
 * Builds the CAR surroundings request. By code, point or bounding box it is a
 * GET with query parameters; by geometry it is a POST with the polygon in the
 * JSON body (`geometria`).
 */
export async function sendCarSurroundings(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const mode = this.getNodeParameter('searchMode') as string;
	const limit = this.getNodeParameter('pageSize', 200) as number;
	const page = this.getNodeParameter('page', 1) as number;
	const output = this.getNodeParameter('includeGeometry', true) as boolean ? 'completa' : 'nenhuma';
	const paging: IDataObject = { limite: limit, pagina: page, geometria_saida: output };

	if (mode === 'geometry') {
		const raw = this.getNodeParameter('geometry', '') as unknown;
		let geometry: unknown = raw;
		if (typeof raw === 'string') {
			try {
				geometry = JSON.parse(raw);
			} catch {
				throw new NodeOperationError(this.getNode(), 'The geometry must be valid GeoJSON');
			}
		}
		if (!geometry || typeof geometry !== 'object' || Array.isArray(geometry)) {
			throw new NodeOperationError(this.getNode(), 'The geometry must be a GeoJSON Polygon or MultiPolygon');
		}
		requestOptions.method = 'POST';
		requestOptions.body = {
			geometria: geometry as IDataObject,
			buffer_m: this.getNodeParameter('buffer', 0) as number,
			...paging,
		};
		return requestOptions;
	}

	if (mode === 'code') {
		mergeQuery(requestOptions, {
			codigo: readText(this, 'carCode', 'The CAR code'),
			raio_m: readRadius(this, 0),
			...paging,
		});
	} else if (mode === 'point') {
		mergeQuery(requestOptions, {
			lat: readNumber(this, 'latitude', 'The latitude'),
			lng: readNumber(this, 'longitude', 'The longitude'),
			raio_m: readRadius(this, 1),
			...paging,
		});
	} else {
		mergeQuery(requestOptions, { bbox: readText(this, 'bbox', 'The bounding box'), ...paging });
	}
	return requestOptions;
}

/**
 * Sends the receipt PDF from a binary property of the input item as the raw
 * request body (`Content-Type: application/pdf`). Refuses files above 5 MB or
 * that do not start with `%PDF-` before sending anything.
 */
export async function sendCarReceipt(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const binaryPropertyName = this.getNodeParameter('binaryPropertyName') as string;
	this.helpers.assertBinaryData(binaryPropertyName);
	const buffer = await this.helpers.getBinaryDataBuffer(binaryPropertyName);
	if (buffer.length > RECEIPT_MAX_BYTES) {
		throw new NodeOperationError(this.getNode(), 'The receipt is larger than 5 MB');
	}
	if (buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
		throw new NodeOperationError(this.getNode(), 'The file is not a PDF');
	}
	requestOptions.body = buffer;
	// Raw bytes, not JSON-encoded; the response is still JSON (Accept below).
	requestOptions.json = false;
	requestOptions.headers = {
		...(requestOptions.headers ?? {}),
		'Content-Type': 'application/pdf',
		Accept: 'application/json',
	};
	return requestOptions;
}

/**
 * Builds the ONR property lookup: an identifier type plus its value, or the
 * CNS and registration number for `cns-matricula`.
 */
export async function sendOnrProperty(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const type = this.getNodeParameter('onrIdType') as string;
	if (type === 'cns-matricula') {
		mergeQuery(requestOptions, {
			tipo: type,
			cns: readText(this, 'cns', 'The CNS'),
			matricula: readText(this, 'registrationNumber', 'The registration number'),
		});
	} else {
		mergeQuery(requestOptions, { tipo: type, valor: readText(this, 'onrValue', 'The identifier') });
	}
	return requestOptions;
}

/**
 * Builds the ONR surroundings request: a point (with radius) or a bounding box,
 * the layers and whether to fetch the full polygon of each registration.
 */
export async function sendOnrSurroundings(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const layers = (this.getNodeParameter('layers', ['registro', 'sigef']) as string[]) ?? [];
	if (layers.length === 0) {
		throw new NodeOperationError(this.getNode(), 'Choose at least one layer');
	}
	const query: IDataObject = {
		camadas: layers.join(','),
		geometria_precisa: this.getNodeParameter('precisePolygon', false) as boolean,
	};
	if ((this.getNodeParameter('searchMode') as string) === 'point') {
		query.lat = readNumber(this, 'latitude', 'The latitude');
		query.lng = readNumber(this, 'longitude', 'The longitude');
		query.raio_m = readRadius(this, 1);
	} else {
		query.bbox = readText(this, 'bbox', 'The bounding box');
	}
	mergeQuery(requestOptions, query);
	return requestOptions;
}

/**
 * Sends the point (`lat`, `lng`) of the ONR jurisdiction lookup.
 */
export async function sendOnrPoint(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	mergeQuery(requestOptions, {
		lat: readNumber(this, 'latitude', 'The latitude'),
		lng: readNumber(this, 'longitude', 'The longitude'),
	});
	return requestOptions;
}
