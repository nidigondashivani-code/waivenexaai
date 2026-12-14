/**
 * Voice gateway: `/api/voice/providers/:providerKey/:operation[/:id]`.
 * All provider calls (ElevenLabs today) run here, server side, through the VoiceProvider interface.
 */
import { handleVoiceGateway } from "@/modules/voice-platform/providers/gateway/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ path: string[] }> };

const handle = async (req: Request, { params }: Ctx) => handleVoiceGateway(req, (await params).path);

export { handle as GET, handle as POST, handle as DELETE };
