import { TRPCError } from '@trpc/server'
import { z } from 'zod'
import { publicProcedure, router } from '../trpc'

// A LAN client can request a scan, never supply a key or image.
export const sshRouter = router({
  status: publicProcedure.query(({ ctx }) => ctx.ssh?.('status') ?? { state: 'unavailable' as const }),
  change: publicProcedure.input(z.enum(['begin', 'scan', 'stop'])).mutation(async ({ ctx, input }) => {
    if (!ctx.ssh) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Temporary SSH unavailable.' })
    if (input === 'scan') {
      const snap = ctx.hal.snapshot()
      if (!snap.online || snap.actuators.pump?.on !== false || !snap.system?.caps.cameras.includes('upper')) {
        throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Wait for the upper camera and an idle pump.' })
      }
    }
    try {
      return await ctx.ssh(input)
    }
    catch {
      throw new TRPCError({ code: 'PRECONDITION_FAILED', message: input === 'scan'
        ? 'No login confirmed. Check the code, hold it steady and retry after ten seconds.'
        : 'Could not change temporary SSH. Refresh and check the unit.' })
    }
  }),
})
