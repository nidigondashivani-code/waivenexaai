/**
 * Fixed ids of seeded Voice Platform rows, so modules can reference each other's seed data.
 * Seeds belong to the demo organization (DEMO_ORG_ID).
 */
export const VOICE_SEED = {
  provider: { elevenlabs: "vpr_elevenlabs" },
  /** Voices other modules reference (the library seeds more). */
  voices: {
    aria: "vv_aria", // female, en-US, warm, conversational
    marcus: "vv_marcus", // male, en-US, confident, sales
    priya: "vv_priya", // female, en-IN, friendly, support
    arjun: "vv_arjun", // male, hi-IN, calm
    sofia: "vv_sofia", // female, es-ES, upbeat
    oliver: "vv_oliver", // male, en-GB, formal
  },
  profiles: {
    frontDesk: "vpf_front_desk", // aria
    sales: "vpf_sales", // marcus
    support: "vpf_support", // priya
    hindi: "vpf_hindi", // arjun
    collections: "vpf_collections", // oliver
    spanish: "vpf_spanish", // sofia
  },
  agents: {
    maya: "vag_maya", // AI Receptionist, PUBLISHED, frontDesk, dep_ops
    arjun: "vag_arjun", // AI Sales Agent, PUBLISHED, sales, dep_sales
    zara: "vag_zara", // AI Customer Support, PUBLISHED, support, dep_cs
    kabir: "vag_kabir", // AI Collection Agent, PAUSED, collections, dep_ops
    nisha: "vag_nisha", // AI Appointment Booking, PUBLISHED, hindi, dep_cs
    ira: "vag_ira", // AI Healthcare Assistant, TESTING, frontDesk
    dev: "vag_dev", // AI Recruiter, DRAFT (wizard step 4)
  },
  knowledge: {
    helpCenter: "vks_help_center",
    productDocs: "vks_product_docs",
    faqs: "vks_faqs",
    policies: "vks_policies",
    customerDb: "vks_customer_db",
    ordersApi: "vks_orders_api",
    ragSupport: "vks_rag_support",
    bookingWorkflow: "vks_booking_workflow",
  },
  workflows: {
    inboundSupport: "vwf_inbound_support",
    leadQualification: "vwf_lead_qualification",
    appointmentBooking: "vwf_appointment_booking",
    paymentReminder: "vwf_payment_reminder",
  },
} as const;
