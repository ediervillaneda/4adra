/**
 * Todos los textos visibles de la PWA (solo español, ADR-019). Las plantillas no llevan
 * literales: así la interfaz se puede traducir después sin buscar textos sueltos.
 */
/** Lo comparten cambiar rol y salir del grupo (`409 LAST_OWNER`). */
const LAST_OWNER_MESSAGE = 'El grupo necesita al menos un Propietario.';
/** Lo comparten las acciones sobre un grupo que se archivó con la pantalla abierta (`409 GROUP_ARCHIVED`). */
const GROUP_ARCHIVED_MESSAGE = 'El grupo está archivado.';

export const TEXTS = {
  appName: '4adra',
  tagline: 'Cuentas claras, gastos compartidos',
  /** Textos que comparten varias funcionalidades (por ejemplo, el diálogo de confirmación). */
  common: {
    cancel: 'Cancelar',
  },
  nav: {
    home: 'Inicio',
    profile: 'Perfil',
    privacy: 'Privacidad',
  },
  login: {
    continueWithGoogle: 'Continuar con Google',
    notInvited:
      'Necesitas una invitación para usar 4adra. Pídele acceso a quien te recomendó la app.',
    genericError: 'No se pudo iniciar sesión. Intenta de nuevo.',
  },
  home: {
    greeting: (name: string): string => `Hola, ${name}`,
    emptyGroupsTitle: 'Tus grupos aparecerán aquí',
    emptyGroupsBody: 'Crea un grupo para empezar a compartir gastos.',
    noActiveGroupsTitle: 'No tienes grupos activos',
    groupsTitle: 'Mis grupos',
    invitationsTitle: 'Invitaciones',
    invitedBy: (name: string, role: string): string => `Te invita ${name} · ${role}`,
    acceptInvitation: 'Aceptar',
    declineInvitation: 'Rechazar',
    invitationAnswerError: 'No se pudo responder la invitación. Intenta de nuevo.',
    invitationsLoadError:
      'No se pudieron cargar tus invitaciones. Recarga la página para intentarlo de nuevo.',
    closedInvitation: {
      INVITATION_EXPIRED: 'Esta invitación ya venció.',
      INVITATION_ALREADY_RESPONDED: 'Ya respondiste esta invitación.',
      INVITATION_NOT_FOUND: 'Esta invitación ya no está disponible.',
      GROUP_ARCHIVED: 'Ese grupo fue archivado.',
    } as Record<string, string>,
    createGroup: 'Crear grupo',
    archivedTitle: 'Archivados',
    reviewProfileHint: 'Revisa tu perfil: confirma tu moneda y zona horaria.',
    reviewProfileAction: 'Ir a mi perfil',
  },
  groups: {
    createTitle: 'Nuevo grupo',
    editTitle: 'Editar grupo',
    edit: 'Editar',
    saveChanges: 'Guardar',
    editDenied: 'No tienes permiso para editar este grupo.',
    editArchived: 'El grupo está archivado: ya no se puede editar.',
    currencyIsFixed: 'La moneda base no se puede cambiar.',
    membersTitle: 'Miembros',
    notFoundTitle: 'Grupo no encontrado',
    backHome: 'Volver al inicio',
    invite: 'Invitar',
    shareInviteLink: 'Compartir enlace',
    changeRole: 'Cambiar rol',
    changeRoleTitle: (name: string): string => `Cambiar el rol de ${name}`,
    changeRoleSave: 'Guardar',
    leaveGroup: 'Salir del grupo',
    leaveGroupTitle: (groupName: string): string => `¿Salir de «${groupName}»?`,
    leaveGroupMessage:
      'Dejarás de ver el grupo. Podrás volver si te invitan de nuevo o entras con un enlace.',
    leaveGroupErrors: {
      LAST_OWNER: LAST_OWNER_MESSAGE,
      GROUP_ARCHIVED: GROUP_ARCHIVED_MESSAGE,
    } as Record<string, string>,
    archiveGroup: 'Archivar grupo',
    archiveGroupTitle: (groupName: string): string => `¿Archivar «${groupName}»?`,
    archiveGroupMessage:
      'No se puede deshacer. El grupo pasará a "Archivados": sus miembros lo seguirán viendo, pero nadie podrá cambiarlo.',
    archiveGroupErrors: {
      PERMISSION_DENIED: 'Solo el Propietario puede archivar el grupo.',
    } as Record<string, string>,
    archivedBanner: 'Grupo archivado: puedes ver sus datos y sus miembros, pero no cambiarlos.',
    removeMember: 'Remover',
    removeMemberTitle: (name: string): string => `¿Remover a «${name}» del grupo?`,
    removeMemberMessage:
      'Dejará de ver el grupo. Podrá volver si lo invitas de nuevo o entra con un enlace.',
    removeMemberErrors: {
      CANNOT_REMOVE_SELF: 'No puedes removerte a ti mismo; para irte, sal del grupo.',
      MEMBER_NOT_FOUND: 'Esa persona ya no es miembro del grupo.',
      PERMISSION_DENIED: 'No tienes permiso para remover a esta persona.',
      GROUP_ARCHIVED: GROUP_ARCHIVED_MESSAGE,
    } as Record<string, string>,
    changeRoleErrors: {
      LAST_OWNER: LAST_OWNER_MESSAGE,
      MEMBER_NOT_FOUND: 'Esa persona ya no es miembro del grupo.',
      PERMISSION_DENIED: 'Solo un Propietario puede cambiar roles.',
      GROUP_ARCHIVED: GROUP_ARCHIVED_MESSAGE,
    } as Record<string, string>,
    inviteTitle: 'Invitar a alguien',
    inviteEmail: 'Correo',
    inviteRole: 'Rol',
    inviteSend: 'Enviar invitación',
    inviteSent: 'Invitación enviada',
    inviteErrors: {
      EMAIL_NOT_ALLOWED: 'Ese correo no está en la lista de acceso de 4adra.',
      MEMBER_ALREADY_ACTIVE: 'Esa persona ya es miembro del grupo.',
      GROUP_ARCHIVED: GROUP_ARCHIVED_MESSAGE,
    } as Record<string, string>,
    name: 'Nombre del grupo',
    description: 'Descripción (opcional)',
    defaultCurrency: 'Moneda base',
    create: 'Crear grupo',
    cancel: 'Cancelar',
    roles: {
      OWNER: 'Propietario',
      ADMINISTRATOR: 'Administrador',
      MEMBER: 'Miembro',
      READ_ONLY: 'Solo lectura',
    } as Record<string, string>,
    errors: {
      required: 'Este campo es obligatorio.',
      length_1_to_120: 'Debe tener entre 1 y 120 caracteres.',
      max_length_500: 'Máximo 500 caracteres.',
      must_be_string: 'Valor inválido.',
      unsupported_currency: 'Moneda no soportada.',
      not_allowed: 'Este campo no se puede cambiar.',
      unknown: 'Valor inválido.',
    } as Record<string, string>,
  },
  balances: {
    tabTitle: 'Balances',
    empty: 'Todavía no hay gastos que repartir',
    paid: (amount: string) => `Pagó ${amount}`,
    consumed: (amount: string) => `Consumió ${amount}`,
    payments: (sent: string, received: string) => `Pagos: envió ${sent} · recibió ${received}`,
    owed: (amount: string) => `Le deben ${amount}`,
    owes: (amount: string) => `Debe ${amount}`,
    settled: 'Al día',
    suggestionsTitle: 'Quién paga a quién',
    suggestionsLoading: 'Cargando sugerencias…',
    suggestionsEmpty: 'No hay nada que saldar',
    suggestion: (from: string, to: string, amount: string) => `${from} le paga a ${to} ${amount}`,
  },
  settlements: {
    tabTitle: 'Liquidaciones',
    loading: 'Cargando pagos…',
    loadError: 'No se pudo cargar el historial de pagos.',
    retry: 'Reintentar',
    empty: 'Todavía no hay pagos registrados.',
    register: 'Registrar pago',
    confirm: 'Confirmar',
    confirmTitle: 'Confirmar pago',
    confirmMessage: (transfer: string) =>
      `¿Confirmas este pago? ${transfer}. El pago se aplicará a los balances del grupo.`,
    pending: 'Pendiente',
    confirmed: 'Confirmado',
    from: 'Quién paga',
    to: 'Quién recibe',
    choose: 'Selecciona una persona',
    amount: (currency: string) => `Monto (${currency})`,
    note: 'Nota (opcional)',
    transfer: (from: string, to: string, amount: string) => `${from} pagó ${amount} a ${to}`,
    errors: {
      SETTLEMENT_AMOUNT_EXCEEDS_DEBT:
        'El pago supera la deuda de quien paga o el saldo a favor de quien recibe.',
      SELF_SETTLEMENT: 'Elige personas distintas para enviar y recibir el pago.',
      INVALID_SETTLEMENT_AMOUNT:
        'Escribe un monto positivo válido. Usa un punto para los decimales.',
      PERMISSION_DENIED: 'No tienes permiso para realizar esta acción.',
      GROUP_ARCHIVED: GROUP_ARCHIVED_MESSAGE,
      STALE_VERSION: 'El pago o los balances cambiaron.',
      INVALID_SETTLEMENT_STATE: 'El pago ya está confirmado.',
      SETTLEMENT_NOT_FOUND: 'No se encontró el pago.',
      VALIDATION_ERROR: 'Revisa los datos del pago e intenta de nuevo.',
      IDEMPOTENCY_CONFLICT: 'El intento ya se usó para otro pago.',
    } as Readonly<Record<string, string>>,
  },
  expenses: {
    tabTitle: 'Gastos',
    empty: 'Todavía no hay gastos',
    paidBy: (name: string) => `Pagó ${name}`,
    formerMember: 'un exmiembro',
    numberedFormerMember: (number: number) => `un exmiembro ${number}`,
    shares: 'Cuánto le toca a cada uno',
    notFoundTitle: 'Gasto no encontrado',
    backToGroup: 'Volver al grupo',
    deletedTitle: 'Gastos eliminados',
    deletedEmpty: 'No hay gastos eliminados.',
    deletedLoadError: 'No se pudieron cargar los gastos eliminados.',
    deletedLoadErrors: {
      GROUP_ARCHIVED: GROUP_ARCHIVED_MESSAGE,
      GROUP_NOT_FOUND: 'Grupo no encontrado',
      PERMISSION_DENIED: 'No tienes permiso para ver los gastos eliminados de este grupo.',
    } as Record<string, string>,
    restore: 'Restaurar',
    restoreLabel: (title: string) => `Restaurar ${title}`,
    restoreSuccess: (title: string) => `Se restauró ${title}.`,
    restoreErrors: {
      STALE_VERSION: 'Este gasto cambió. Vuelve a abrir la lista de gastos eliminados.',
      GROUP_ARCHIVED: GROUP_ARCHIVED_MESSAGE,
      PERMISSION_DENIED: 'No tienes permiso para restaurar gastos en este grupo.',
      GROUP_NOT_FOUND: 'Grupo no encontrado',
      EXPENSE_NOT_FOUND: 'Gasto no encontrado',
    } as Record<string, string>,
    create: 'Nuevo gasto',
    createTitle: 'Nuevo gasto',
    edit: 'Editar',
    editTitle: 'Editar gasto',
    editPermissionDenied: 'No tienes permiso para editar gastos en este grupo.',
    delete: 'Eliminar',
    deleteTitle: '¿Eliminar este gasto?',
    deletePermissionDenied: 'No tienes permiso para eliminar gastos en este grupo.',
    deleteMessage:
      'El gasto desaparecerá de la lista del grupo y dejará de contar en los balances.',
    staleVersion: 'Este gasto cambió. Vuelve a abrirlo para ver lo nuevo.',
    title: 'Título',
    amount: 'Monto',
    expenseDate: 'Fecha',
    description: 'Descripción (opcional)',
    splitType: 'Cómo se reparte',
    splitEqual: 'En partes iguales',
    splitExact: 'Por montos exactos',
    splitPercentage: 'Por porcentajes',
    splitShares: 'Por partes',
    sharesOf: (name: string) => `Partes de ${name}`,
    shareCount: (shares: number) => (shares === 1 ? '1 parte' : `${shares} partes`),
    invalidSharesSplit: 'Cada persona marcada necesita un número entero de partes mayor que cero.',
    percentageOf: (name: string) => `Porcentaje de ${name}`,
    /** "33.5" → "33,5 %". */
    percent: (value: string) => `${value.replace('.', ',')} %`,
    invalidPercentageSplit:
      'Cada persona marcada necesita un porcentaje mayor que cero, con hasta dos decimales, y la suma debe ser 100.',
    amountOf: (name: string) => `Monto de ${name}`,
    missing: (amount: string) => `Faltan ${amount} por repartir`,
    over: (amount: string) => `Sobran ${amount}`,
    splitComplete: 'Reparto completo',
    splitIncomplete: 'Falta el monto de alguien marcado',
    splitIncompletePercentage: 'Falta el porcentaje de alguien marcado',
    invalidSplit:
      'Cada persona marcada necesita un monto mayor que cero y la suma debe ser el total. Escribe los montos sin puntos de miles.',
    payer: 'Pagó',
    participants: 'Se reparte entre',
    noParticipants: 'Elige al menos una persona.',
    /** Rechazos que no son de un campo: se muestran junto a "Guardar". */
    saveErrors: {
      GROUP_ARCHIVED: GROUP_ARCHIVED_MESSAGE,
      PERMISSION_DENIED: 'No tienes permiso para registrar gastos en este grupo.',
      EXPENSE_NOT_FOUND: 'Gasto no encontrado',
      IDEMPOTENCY_CONFLICT: 'No se pudo guardar el gasto. Vuelve a abrir el formulario.',
      GROUP_NOT_FOUND: 'Grupo no encontrado',
    } as Record<string, string>,
    memberNotActive:
      'Quien pagó o alguien del reparto ya no es miembro del grupo. Vuelve a abrir el formulario.',
    save: 'Guardar',
    cancel: 'Cancelar',
    invalidAmount: (currency: string) =>
      currency === 'COP'
        ? 'Escribe un monto mayor que cero, sin decimales en COP.'
        : `Escribe un monto mayor que cero, con hasta 2 decimales en ${currency}.`,
    invalidDate: 'Elige una fecha válida.',
  },
  inviteLinks: {
    dialogTitle: 'Compartir enlace',
    explanation: 'Quien lo abra entra al grupo como Miembro. El enlace vale 7 días.',
    replaceWarning: 'Si creas uno nuevo, el anterior deja de servir.',
    create: 'Crear enlace',
    copy: 'Copiar',
    copied: 'Enlace copiado',
    copyFailed: 'No se pudo copiar. Copia el enlace a mano.',
    share: 'Compartir',
    close: 'Cerrar',
    shareText: (groupName: string): string => `Te invito a «${groupName}» en 4adra`,
    invitedTo: (groupName: string): string => `Te invitan a «${groupName}»`,
    join: 'Unirme',
    unavailable: {
      INVITE_LINK_NOT_FOUND: 'Este enlace ya no sirve. Pide uno nuevo a quien te lo compartió.',
      INVITE_LINK_EXPIRED: 'Este enlace ya venció. Pide uno nuevo a quien te lo compartió.',
    } as Record<string, string>,
  },
  profile: {
    title: 'Mi perfil',
    photoAlt: (name: string): string => `Foto de ${name}`,
    photoFromGoogle: 'La foto viene de tu cuenta de Google.',
    displayName: 'Nombre',
    email: 'Correo',
    preferredCurrency: 'Moneda preferida',
    language: 'Idioma',
    timeZone: 'Zona horaria',
    timeZoneSearch: 'Busca tu ciudad, por ejemplo Bogota',
    save: 'Guardar',
    saved: 'Perfil guardado',
    signOut: 'Cerrar sesión',
    languages: { es: 'Español', en: 'Inglés' } as Record<string, string>,
    errors: {
      required: 'Este campo es obligatorio.',
      length_1_to_100: 'Debe tener entre 1 y 100 caracteres.',
      must_be_string: 'Valor inválido.',
      must_be_https_url: 'Debe ser una dirección https://.',
      unsupported_currency: 'Moneda no soportada.',
      unsupported_language: 'Idioma no soportado.',
      invalid_time_zone: 'Zona horaria no válida.',
      not_allowed: 'Este campo no se puede cambiar.',
      unknown: 'Valor inválido.',
    } as Record<string, string>,
  },
  errors: {
    generic: 'Algo salió mal.',
    withReference: (requestId: string): string =>
      `Algo salió mal. Código de referencia: ${requestId}.`,
    userDisabled: 'Tu cuenta está deshabilitada. Escribe a privacidad@edier.me.',
    offline: 'Sin conexión. Algunas acciones no están disponibles.',
    dismiss: 'Cerrar',
  },
  notFound: {
    title: 'Esta página no existe',
    backHome: 'Volver al inicio',
  },
  loading: 'Cargando…',
} as const;

/** Contenido de la política de privacidad (spec §6). Fecha: 11 de noviembre de 2026. */
export const PRIVACY = {
  title: 'Política de privacidad',
  updatedAt: 'Última actualización: 11 de noviembre de 2026',
  contactEmail: 'privacidad@edier.me',
  sections: [
    {
      heading: 'Quién es responsable',
      paragraphs: [
        '4adra es una aplicación para llevar cuentas claras de gastos compartidos. Para cualquier pregunta sobre tus datos escribe a privacidad@edier.me.',
      ],
    },
    {
      heading: 'Qué datos guardamos',
      paragraphs: [
        'Al iniciar sesión con Google guardamos tu nombre, tu correo y tu foto de perfil de Google.',
        'También guardamos tus preferencias (moneda, idioma y zona horaria), tus sesiones activas y un registro de auditoría de los cambios que haces.',
        'Google nos entrega tokens de acceso al iniciar sesión; los guardamos cifrados y no los usamos para nada más.',
      ],
    },
    {
      heading: 'Qué datos no recolectamos',
      paragraphs: [
        'No pedimos ni guardamos tu número de teléfono, tu ubicación, tus contactos ni datos de pago.',
        'No usamos publicidad ni herramientas de analítica de terceros.',
        'Las fuentes tipográficas se cargan desde Google Fonts, por lo que tu navegador se conecta a los servidores de Google para descargarlas.',
      ],
    },
    {
      heading: 'Dónde y para qué',
      paragraphs: [
        'Tus datos se guardan en Cloudflare (base de datos D1) y se usan solo para que la aplicación funcione. No los vendemos ni los compartimos con nadie.',
      ],
    },
    {
      heading: 'Cookies',
      paragraphs: [
        'Usamos una única cookie, la de sesión, que es esencial para mantenerte conectado. No usamos cookies de seguimiento.',
      ],
    },
    {
      heading: 'Borrar tus datos',
      paragraphs: [
        'Puedes pedir que borremos tus datos escribiendo a privacidad@edier.me. Lo hacemos en un plazo máximo de 30 días. Solo conservamos el registro de auditoría financiera con identificadores que no te identifican directamente.',
      ],
    },
  ],
} as const;
