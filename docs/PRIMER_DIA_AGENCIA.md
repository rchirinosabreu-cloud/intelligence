# Primer día de una agencia

Ten a mano el enlace de tu instalación, el correo administrador y la clave temporal que te entregó el operador. Para el ensayo usa una persona, un cliente y una pieza de muestra. Recorre los módulos de tu plan.

## Entra y protege tu cuenta

1. Comprueba el nombre de la agencia, escribe tu correo y clave temporal y pulsa **Acceder**. En **Actualiza tu contraseña**, elige una clave nueva de al menos diez caracteres. Pulsa **Guardar nueva contraseña** y vuelve a entrar.
2. Si se solicita verificación en dos pasos, pulsa **Vincular mi app autenticadora**. Escanea el QR en tu app, escribe sus seis dígitos y pulsa **Activar verificación en dos pasos**. Guarda los códigos de respaldo en tu gestor de contraseñas y pulsa **Ya los guardé, terminar**.
3. En **Inicio**, comprueba tus módulos. En el piloto con módulos seleccionados también figura la zona horaria. [Acceso en móvil](piloto-agencia/acceso-movil.png) · [Inicio del piloto](piloto-agencia/inicio-movil.png)

## Da acceso a una persona

En **Equipo → Añadir miembro**, completa **Nombre completo**, **Cargo** y el correo. Elige el **Rol de Permisos del Sistema** y los **Permisos por Módulo**. Para ensayar acceso restringido, selecciona **VIEWER (Lector)** y marca sus módulos. Pulsa **Guardar**.

Con correo se crea una cuenta. Sin correo solo se crea la ficha en el directorio. **Acceso inicial listo** muestra su clave temporal una vez. Usa **Copiar acceso** y entrégalo por un canal privado. Pide a la persona que entre desde otro navegador, cambie su clave y compruebe sus módulos. [Detalles sobre el primer acceso](ONBOARDING_AND_INITIAL_ACCESS.md)

## Prepara el trabajo de un cliente

- **Clientes.** Pulsa **Nuevo cliente**, escribe «Librería Faro», revisa la **URL (slug)** y pulsa **Crear espacio**. Encuentra el cliente en el directorio y abre su ficha.
- **Parrillas.** Pulsa **Nueva parrilla**, elige el cliente, mes y año y pulsa **Crear Parrilla**. Ábrela, elige **Nueva pieza**, completa los datos y pulsa **Crear Pieza**. Vuelve a abrir la parrilla para comprobar que se guardó.
- **Cotizaciones**, si está contratado. Pulsa **Nueva Cotización**, elige el cliente y agrega un servicio con nombre, cantidad y precio. Revisa el emisor y el total en **Ver como el cliente**. Pulsa **Guardar como Borrador** y localiza el borrador en el listado. [Ejemplo de propuesta en móvil](piloto-agencia/cotizacion-movil.png)

## Reconoce el recorrido simulado de Facebook e Instagram

Haz esta parte con las capturas del ensayo técnico. La pantalla de autorización simulada se preparó para esa prueba puntual. Deja **Conectar página** sin pulsar en la instalación de la agencia.

1. Ubica **Redes conectadas** en la ficha del cliente. En el ensayo, una administradora eligió **Conectar página → Facebook e Instagram** y autorizó en un proveedor local. [Ubicación en la ficha](piloto-agencia/redes.png)
2. En la primera captura, identifica la página de Facebook «Librería Faro» y su Instagram profesional `@libreria.faro`. En la segunda, comprueba que las dos cuentas figuran conectadas. En la tercera, señala cuál muestra **Reconectar** y cuál sigue activa. [Selección](https://github.com/rchirinosabreu-cloud/intelligence/blob/d0c0962be621040db4f97e96d637b1c13c4108e0/docs/piloto-agencia/meta-simulado/seleccion-390.png) · [Cuentas conectadas](https://github.com/rchirinosabreu-cloud/intelligence/blob/d0c0962be621040db4f97e96d637b1c13c4108e0/docs/piloto-agencia/meta-simulado/cuentas-conectadas-390.png) · [Tras desconectar Instagram](https://github.com/rchirinosabreu-cloud/intelligence/blob/d0c0962be621040db4f97e96d637b1c13c4108e0/docs/piloto-agencia/meta-simulado/instagram-desconectado-390.png)

El operador puede repetir la parte de servidor con `node --test tests/metaPageAuthorization.test.js tests/socialAccountService.test.js` desde un checkout con las dependencias instaladas. Estas pruebas usan un proveedor simulado.

## Quién configura qué

| Administrador de la agencia | Operador de la instalación |
| --- | --- |
| Personas y permisos dentro del plan | Primer administrador, dominio, marca, zona horaria y módulos contratados |
| Clientes, parrillas y cotizaciones contratadas | Datos fiscales y remitente de la agencia |
| Autorización y selección de sus cuentas sociales, con quien las administra en el proveedor | Aplicación del proveedor, dirección de regreso y credenciales del servidor |

[Guía de instalación para el operador](INSTALAR_AGENCIA.md)

## Registro del ensayo

Agencia __________ · Fecha __________ · Participante __________ · Persona de apoyo __________

Marca cada tarea como **solo**, **con ayuda**, **pendiente** o **fuera del plan**. Mide hasta que la persona compruebe el resultado. Anota la ayuda exacta, sin claves ni códigos.

| Tarea | Resultado | Minutos | ¿Dónde pidió ayuda? |
| --- | --- | --- | --- |
| Entrar, cambiar clave y completar MFA si se solicita | | | |
| Crear una cuenta y comprobar sus permisos | | | |
| Crear un cliente y encontrar su ficha | | | |
| Crear la parrilla y recuperar la pieza | | | |
| Identificar en las capturas qué cuenta sigue conectada | | | |
| Recuperar el borrador de cotización | | | |

Tiempo total __________ · Minutos de apoyo __________ · Mejora para la próxima agencia __________
