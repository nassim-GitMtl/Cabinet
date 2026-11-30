import { getFormEvidence } from "@/features/forms/server";
import { requireClinicContext } from "@/server/auth/context";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ responseId: string }> }) {
  const { responseId } = await params;
  const ctx = await requireClinicContext();
  try {
    const data = await getFormEvidence(ctx, responseId);
    const body = {
      schema: "cuspide.patient-form-evidence.v1",
      clinic: { id: ctx.organizationId, name: ctx.organization.name },
      patient: { id: data.patient.id, number: data.patient.patientNumber },
      template: { id: data.version.id, key: data.version.key, version: data.version.versionNo, category: data.version.category, title: data.version.title, description: data.version.description, consentText: data.version.consentText, questions: data.version.questions },
      response: { id: data.response.id, recordedAt: data.response.recordedAt.toISOString(), source: data.response.source, language: data.response.language, answers: data.response.answers, contentHash: data.response.contentHash, correctsResponseId: data.response.correctsResponseId },
      signatures: data.signatures.map((signature) => ({ id: signature.id, role: signature.role, signerName: signature.signerName, signerUserId: signature.signerUserId, statement: signature.statement, language: signature.language, signedAt: signature.signedAt.toISOString(), evidenceHash: signature.evidenceHash })),
      events: data.events.map((event) => ({ id: event.id, kind: event.kind, reason: event.reason, linkedResponseId: event.linkedResponseId, actorUserId: event.actorUserId, occurredAt: event.occurredAt.toISOString() })),
    };
    return Response.json(body, { headers: { "Cache-Control": "private, no-store", "Content-Disposition": `attachment; filename="form-evidence-${responseId}.json"`, "X-Content-Type-Options": "nosniff" } });
  } catch {
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
}
