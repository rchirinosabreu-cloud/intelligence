# Actividad y Google Calendar (§10)

## Comprobación del calendario operativo

Los cambios del calendario, de sus tarjetas o de la configuración por agencia deben pasar el recorrido de Chromium del operador original. Abre **Actividad → Calendario Operativo** con datos ficticios. Con una cuenta administradora habilitada para Bria, comprueba que la tarjeta **Buzones que lee Bria** se dibuja y abre **Conectar buzón**. Con una cuenta de equipo sin ese permiso, comprueba que puede trabajar en el calendario. El recorrido se ejecuta en CI desde `tests/browser/operationalCalendarMailbox.mjs`.

## 10. Destino y reciprocidad de Google Calendar

- Al crear un evento o generar Meet desde Actividad, la cuenta enviada debe coincidir con la selección visible. Mantener opción vacía explícita, orden estable y elección durante las actualizaciones de conexiones; bloquear creación sin cuenta activa. El backend de creación nunca sustituye una selección vacía o inválida por Coordinador ni por otra cuenta.
- El selector de creación significa el calendario principal de la cuenta elegida, independientemente del tipo de evento. Verificar identidad OAuth, calendario principal y permiso de escritura antes de persistir la intención. Una configuración histórica que apunte a otro calendario debe producir un error explícito, no una reparación silenciosa. Un fallo temporal de Google no desactiva credenciales; una identidad incompatible exige reconectar solo esa conexión.
- Conservar el par conexión/calendario persistido y la identidad de solicitud al reintentar. Los eventos existentes no cambian de organizador mediante una edición normal: mostrar el origen bloqueado y rechazar cambios de cuenta/calendario en backend. Un traslado futuro requiere un flujo específico con verificación; nunca ignorar el PATCH ni duplicar el evento.
- No inventar Coordinador como organizador cuando Google no lo devuelve. Las pruebas deben cubrir apertura antes de cargar cuentas, actualización de conexiones y creación para ambos destinos. Dobles de Google y persistencia no certifican entrega real; diferenciar comprobaciones locales de validación productiva. Informe: `docs/CALENDAR_ACCOUNT_ROUTING_AUDIT_2026-09-08.md`.
