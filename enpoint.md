# API Endpoint Documentation

## Overview

* **Base URL:** `http://localhost:8080`
* **Protocol:** HTTP/JSON
* **Authentication:** Bearer Token via HTTP Header `Authorization: Bearer <jwt_token>`

---

## Summary Table

Live inventory from `GET /v3/api-docs` (Spring security is method-level, so the
OpenAPI `security` block is empty — the roles below come from the running
controllers).

| # | Method | Path | Auth Required | Target Module |
| --- | --- | --- | --- | --- |
| 1 | `POST` | `/api/auth/login` | Public | Auth |
| 2 | `POST` | `/api/users/register` | Public | Users |
| 3 | `GET` | `/api/users/me` | Bearer (any role) | Users |
| 4 | `PUT` | `/api/users/me` | Bearer (any role) | Users |
| 5 | `PUT` | `/api/users/me/provider-onboarding` | `ROLE_PROVEEDOR` | Users |
| 6 | `PATCH` | `/api/users/me/inactivate` | Bearer (any role) | Users |
| 7 | `GET` | `/api/roles` | Public | Users |
| 8 | `GET` | `/api/services` | Public | Services |
| 9 | `POST` | `/api/services` | `ROLE_PROVEEDOR` | Services |
| 10 | `PUT` | `/api/services/{id}` | `ROLE_PROVEEDOR` (owner) | Services |
| 11 | `PATCH` | `/api/services/{id}/inactivate` | `ROLE_PROVEEDOR` (owner) | Services |
| 12 | `GET` | `/api/categories` | Bearer (any role) | Categories |
| 13 | `POST` | `/api/categories` | `ROLE_PROVEEDOR` / `ROLE_ADMIN` | Categories |
| 14 | `GET` | `/api/schedules/service/{serviceId}` | Bearer | Schedules |
| 15 | `POST` | `/api/schedules/service/{serviceId}` | `ROLE_PROVEEDOR` (owner) | Schedules |
| 16 | `GET` | `/api/blocks/provider` | `ROLE_PROVEEDOR` | Blocks |
| 17 | `POST` | `/api/blocks/provider` | `ROLE_PROVEEDOR` | Blocks |
| 18 | `DELETE` | `/api/blocks/{id}` | `ROLE_PROVEEDOR` (owner) | Blocks |
| 19 | `GET` | `/api/availability` | Bearer (any role) | Availability |
| 20 | `POST` | `/api/reservations` | `ROLE_CLIENTE` | Reservations |
| 21 | `GET` | `/api/reservations/provider` | `ROLE_PROVEEDOR` | Reservations |
| 22 | `GET` | `/api/clients` | `ROLE_PROVEEDOR`, `ROLE_ADMIN` | Clients |
| 23 | `GET` | `/api/clients/{id}` | `ROLE_PROVEEDOR`, `ROLE_ADMIN` | Clients |
| 24 | `GET` | `/api/clients/{id}/reservations` | `ROLE_PROVEEDOR`, `ROLE_ADMIN` | Clients |

> The detailed sections below cover only the original endpoints. For the full
> request/response shapes of 8–24, read the live spec
> (`http://localhost:8080/v3/api-docs`) and the mirrors in
> `src/services/types/api.ts`.

---

## Endpoints

### 1. Authentication

#### `POST /api/auth/login`

Authenticates a user and generates a JWT.

* **Authentication:** Public
* **Headers:** `Content-Type: application/json`
* **Request Body:**

```json
{
  "correo": "user@example.com",
  "password": "Password123"
}

```

* **Response `200 OK`:**

```json
{
  "jwt": "eyJhbGciOiJIUzI1NiJ9...",
  "idUsuario": 1,
  "nombre": "Juan",
  "correo": "user@example.com",
  "rol": "CLIENTE"
}

```

* **Response `401 Unauthorized`:**

```json
{
  "error": "Correo o contraseña inválidos"
}

```

---

### 2. Users & Roles

#### `POST /api/users/register`

Registers a new user in the platform.

* **Authentication:** Public
* **Headers:** `Content-Type: application/json`
* **Request Body:**

```json
{
  "nombre": "Juan",
  "apellido": "Pérez",
  "correo": "juan.perez@example.com",
  "password": "PasswordSegura123",
  "idTipoDocumento": 1,
  "numeroDocumento": "123456789",
  "telefono": "3001234567",
  "idCiudad": 1,
  "idTipoProveedor": null,
  "idRol": 1
}

```

* **Response `201 Created`:**

```json
{
  "idUsuario": 1,
  "nombre": "Juan",
  "apellido": "Pérez",
  "correo": "juan.perez@example.com",
  "idTipoDocumento": 1,
  "numeroDocumento": "123456789",
  "telefono": "3001234567",
  "idCiudad": 1,
  "idTipoProveedor": null,
  "role": {
    "idRol": 1,
    "nombre": "Cliente"
  }
}

```

#### `GET /api/roles`

Retrieves available user roles for self-registration.

* **Authentication:** Public
* **Response `200 OK`:**

```json
[
  {
    "idRol": 1,
    "nombre": "Cliente"
  },
  {
    "idRol": 2,
    "nombre": "Proveedor de Servicios"
  }
]

```

---

### 3. Clients Management

#### `GET /api/clients`

Retrieves a paginated list of clients filtered by search criteria.

* **Authentication:** Bearer Token (`ROLE_PROVEEDOR` or `ROLE_ADMIN`)
* **Query Parameters:**
* `searchTerm` (optional, string): Filters by `nombre`, `apellido`, `correo`, or `telefono`.
* `page` (optional, integer, default: `0`): Page index.
* `size` (optional, integer, default: `10`): Items per page.


* **Response `200 OK`:**

```json
{
  "content": [
    {
      "idUsuario": 1,
      "nombre": "Juan",
      "apellido": "Pérez",
      "correo": "juan.perez@example.com",
      "telefono": "3001234567",
      "estadoCuenta": "ACTIVA"
    }
  ],
  "pageable": {
    "pageNumber": 0,
    "pageSize": 10
  },
  "totalElements": 1,
  "totalPages": 1,
  "size": 10,
  "number": 0,
  "empty": false
}

```

#### `GET /api/clients/{id}`

Retrieves detailed information for a specific client.

* **Authentication:** Bearer Token (`ROLE_PROVEEDOR` or `ROLE_ADMIN`)
* **Path Parameters:**
* `id` (required, long): User ID.


* **Response `200 OK`:**

```json
{
  "idUsuario": 1,
  "nombre": "Juan",
  "apellido": "Pérez",
  "correo": "juan.perez@example.com",
  "telefono": "3001234567",
  "numeroDocumento": "123456789",
  "idTipoDocumento": 1,
  "idCiudad": 1,
  "estadoCuenta": "ACTIVA",
  "notasEspeciales": null
}

```

* **Response `400 Bad Request`:**

```json
{
  "error": "Usuario no encontrado"
}

```

#### `GET /api/clients/{id}/reservations`

Retrieves paginated reservation history for a specific client.

* **Authentication:** Bearer Token (`ROLE_PROVEEDOR` or `ROLE_ADMIN`)
* **Path Parameters:**
* `id` (required, long): User ID.


* **Query Parameters:**
* `page` (optional, integer, default: `0`)
* `size` (optional, integer, default: `10`)


* **Response `200 OK`:**

```json
{
  "content": [
    {
      "id": 1,
      "servicioNombre": "Mantenimiento General",
      "fechaInicio": "14:30:00",
      "estado": "ACTIVA"
    }
  ],
  "pageable": {
    "pageNumber": 0,
    "pageSize": 10
  },
  "totalElements": 1,
  "totalPages": 1,
  "size": 10,
  "number": 0,
  "empty": false
}

```

---

### 4. Services Module

#### `GET /api/services`

Retrieves active services with optional multi-criteria filtering.

* **Authentication:** Public
* **Query Parameters:**
* `providerId` (optional, long): Filter by provider ID.
* `category` (optional, string): Filter by service category.
* `minPrice` (optional, number): Minimum price threshold.
* `maxPrice` (optional, number): Maximum price threshold.
* `page` (optional, integer, default: `0`)
* `size` (optional, integer, default: `10`)


* **Response `200 OK`:**

```json
{
  "content": [
    {
      "id": 1,
      "nombre": "Plomería residencial",
      "descripcion": "Reparación de tuberías y fugas",
      "categoria": "Hogar",
      "duracion": 60,
      "precio": 50000.00,
      "idProveedor": 2,
      "idRecursos": 1,
      "activo": true
    }
  ],
  "pageable": {
    "pageNumber": 0,
    "pageSize": 10
  },
  "totalElements": 1,
  "totalPages": 1,
  "size": 10,
  "number": 0,
  "empty": false
}

```

#### `POST /api/services`

Creates a new service offered by the authenticated provider.

* **Authentication:** Bearer Token (`ROLE_PROVEEDOR`)
* **Headers:** `Content-Type: application/json`
* **Request Body:**

```json
{
  "nombre": "Plomería residencial",
  "descripcion": "Reparación de tuberías y fugas",
  "categoria": "Hogar",
  "duracion": 60,
  "precio": 50000.00,
  "idRecursos": 1
}

```

* **Response `201 Created`:**

```json
{
  "id": 1,
  "nombre": "Plomería residencial",
  "descripcion": "Reparación de tuberías y fugas",
  "categoria": "Hogar",
  "duracion": 60,
  "precio": 50000.00,
  "idProveedor": 2,
  "idRecursos": 1,
  "activo": true
}

```