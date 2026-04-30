# Exemplo Mensageria com RabbitMQ (Backend)

Esta aplicação backend foi concebida em Node.js e utiliza o **RabbitMQ** como infraestrutura de comunicação através do padrão **RPC (Remote Procedure Call)**, substituindo totalmente a tradicional API REST HTTP (Node Express).

## Como Funciona

Ao iniciar, a aplicação conecta-se ao servidor RabbitMQ (esperado em `amqp://localhost`) e estabelece *consumers* (ouvintes) em duas filas específicas:

1. **`rpc_clientes_listar`**: Aguarda solicitações para ler o banco de dados. Lê a lista de clientes salva no **SQLite** e responde para quem chamou com todos os clientes em formato JSON.
2. **`rpc_clientes_salvar`**: Aguarda um payload JSON de um novo cliente. Este worker faz o *insert* no SQLite e devolve uma mensagem de resposta confirmando o salvamento e retornando os dados (incluindo o ID auto-gerado).

### O Padrão RPC
Como não utilizamos REST GET/POST, quem enviou a mensagem (ex: API Gateway, Frontend suportado ou outro microsserviço) precisa saber a resposta (Ex: O ID que acabou de ser salvo). 

Nesse padrão, a mensagem de ida engloba duas propriedades importantes:
- **`replyTo`**: Nome da "fila de callback/resposta" provisória que o publicador criou e está escutando.
- **`correlationId`**: Um ID único para aquela transação.

Quando o Backend processa a operação no banco, em vez de enviar o dado final para o limbo ou um banco, ele usa a propriedade `replyTo` para enviar o dado como resposta à quem publicou a requisição e devolve utilizando mesmo `correlationId` anexado.

---

## Pré-requisitos

1. **Node.js** instalado (versão 18+).
2. **Docker** para subir uma instância local fácil do RabbitMQ (opcional se você já possuir e tiver o client na sua máquina local apontando em localhost:5672).

---

## Como Rodar e Testar

### 1. Iniciar o Servidor RabbitMQ

Caso você não tenha um servidor AMQP rodando localmente na porta 5672, suba rapidamente um container usando Docker:

```bash
docker run -d --rm --name rabbitmq -p 5672:5672 -p 15672:15672 rabbitmq:3-management
```

*(Opcional: O status das filas e da troca de mensagens podem ser monitoradas em real-time na URL http://localhost:15672 com usuário `guest` e senha `guest`.)*

### 2. Instalar as dependências e rodar o Backend

Certifique-se de estar na pasta `backend/` e instale as dependências:
```bash
npm install
```

Em seguida, inicialize a sua aplicação servidora:
```bash
npm run dev
```

Você deverá ver isto no console para confirmar o sucesso:
```text
Conectado ao banco de dados SQLite.
 [x] Awaiting RPC requests on RabbitMQ...
```
*(Para o teste, mantenha este terminal aberto)*

### 3. Executando um Teste Prático (Simulando o Frontend / API Gateway)

Para demonstrar a comunicação acontecendo entre componentes através do padrão **RabbitMQ RPC**, foi provisionado um script chamado `test_rpc.js`. Ele atua como um sistema Cliente/Client simulando o comportamento de chamada via HTTP.

Abra uma **nova aba de terminal / Prompt**, navegue até a pasta `backend/` contendo os arquivos desta aplicação e chame:
```bash
node test_rpc.js
```

**O que deverá ocorrer:**
1. O script de teste conectará ao RabbitMQ.
2. Ele provisionará os *listeners* provisórios via `replyTo` e executará o fluxo de chamada de inserção enviando os dados JSON cru na fila de `salvar`.
3. O `index.js` agirá processando os dados e gravando.
4. O `test_rpc.js` receberá a resposta do RabbitMQ e imprimirá o status e o ID final criado. Em seguida, listará todos os usuários da base.
