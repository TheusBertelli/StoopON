# Changelog

## 1.2.0 — Avatares ilustrados, ícones e animações
- Substituídos os avatares emoji por nove personagens PNG enviados pelo usuário, compartilhados entre seleção, jogadores, chat e resultados.
- Substituídos ícones decorativos da interface por SVGs cartoonescos próprios, mantendo os emojis apenas nas figurinhas e mensagens do chat.
- Corrigido o dimensionamento do painel de chat, limitando lista, figurinhas e formulário à largura disponível, inclusive em telas menores.
- Adicionada animação de STOP com placa ilustrada e nome do jogador logo abaixo, exibida ao entrar na fase de conferência quando alguém encerra a rodada.
- Adicionadas transições suaves entre fases e interações com respeito à preferência de movimento reduzido do sistema.
- Nenhuma regra de partida, validação, votação, pontuação ou sincronização foi alterada.
- Atualizados os identificadores de versão e cache-busting para `1.2.0`.


## 1.1.1 — Correções de interface
- Corrigido o desenho e removida a rotação da engrenagem no cabeçalho das configurações.
- A lista de jogadores agora ocupa apenas a altura necessária, sem um bloco vazio excessivo abaixo dos participantes.
- O detalhamento dos pontos ganhou rolagem interna e altura limitada para não esticar todo o tabuleiro ao expandir os resultados.
- A votação voltou a posicionar as respostas logo abaixo do título e restaurou o cartão lilás para respostas marcadas como inválidas.
- Removida a legenda “DENUNCIAR”; o indicador “VALIDADO!” continua aparecendo quando uma resposta é aprovada.
- Nenhuma regra de jogo, voto, cálculo de pontos ou sincronização foi alterada.
- Atualizados os identificadores de versão e cache-busting para `1.1.1`.

## 1.1.0 — StoopON! / Sunset Game
- Renomeada a identidade visível do jogo para **StoopON!** (marca, título e metadados da página).
- Aplicada a paleta Sunset Game: roxo noite `#181124`, painel `#2b204e`, amarelo `#ffd000`, laranja `#ff6b35` e texto marfim `#fff8e8`.
- Mantida a estrutura visual arcade, com molduras, cartões, hexágono de letra e botões arredondados.
- Removidos efeitos de brilho difuso; as sombras restantes são curtas e escuras.
- Nenhuma regra de partida, votação, pontuação ou sincronização foi alterada.
- Atualizados os identificadores de versão e o cache-busting para `1.1.0`.
- Testes automatizados: 14/14 aprovados.

## 1.0.0 — Versão-base
- Jogo de Stop/Adedonha multiplayer com criação e entrada em salas.
- Lobby e configuração de partidas, rodadas com letra sorteada, preenchimento de categorias e encerramento por STOP.
- Conferência das respostas, votação, cálculo de pontuação, resultados e ranking.
- Chat em tempo real e suporte à reconexão de jogadores.
