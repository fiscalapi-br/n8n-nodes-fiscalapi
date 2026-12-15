# Changelog

## 0.9.0

- New resource: IBS/CBS Screening (Screen Producer). Sends the CPF of a rural producer in the request body, with the purpose and, optionally, the name and the producer declaration (JSON), and returns the screening level from 1 to 4 with dated reasons, legal basis, questions to ask the producer and when to check again. Evidence-based screening, not an official registration. Each screening costs 20 credits, plus 1 per company checked in Simples Nacional (up to 3); limits per account: 2,000 a day and 3 at a time. Do not turn on **Retry On Fail**.

## 0.8.0

- Rural Property: 8 new operations for CAR and ONR. CAR: Get CAR Property, Get CAR Surroundings (by CAR code, point, bounding box or polygon), Get CAR Statement, Get CAR Registrations, Read CAR Receipt (PDF from a binary property, up to 5 MB, sent as the raw body). ONR: Get ONR Property, Get ONR Surroundings, Get ONR Jurisdiction. Each call is one billed query; do not turn on **Retry On Fail** for Get CAR Statement. Read CAR Receipt must be smoke-tested on a real n8n before release (raw PDF body).

## 0.7.0

- New resource: NFSe Issuance (Issue, Get, Get Many with cursor pagination, Cancel, Get XML and Get PDF as binary files). The A1 certificate and the issuing company are registered once through the API; the README shows the setup and how the issuance webhook reuses the NF-e Monitor signature check.

## 0.6.0

- New resource: NFe Monitor (Add Keys, Remove Keys, Get Many with cursor pagination, Get). Webhook notices are received with n8n's Webhook node; the README shows how to verify the `X-FiscalAPI-Assinatura` signature in a Code node.

## 0.5.0

- Certificate → Get Federal CND now works for a CPF: new Date of Birth field, shown when the document type is CPF (Receita Federal requires it).

## 0.4.0

- New resource: DIFAL (Get Outbound DIFAL, beta): NF-e with DIFAL and FCP, payment slip status and open amount per destination state for one month, using the A1 certificate of the issuer.

## 0.3.0

- New resource: CTe (Get XML by access key, using the A1 certificate of a party to the document).

## 0.2.0

- New resources: NFS-e (Get by access key, optional DANFSe PDF) and Simples Nacional (Get by CNPJ).

## 0.1.0

- Initial release: State Registration, Company, Certificate, NF-e, Rural Property and Producer Profile resources.
