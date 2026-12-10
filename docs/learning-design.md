# Aprendizagem estratégica e autonomia

## Praticar primeiro, análise por atalho

Desde 06/12/2026 a tela de decisão abre no desafio (Praticar decisão): o jogador escolhe antes de ver a resposta, recebe um veredito e só então abre a análise completa. Isso segue a ordem de aprendizagem (tentar, ser julgado, aprender). Quem só quer consultar usa "Pular para a análise" ou `?mode=analysis`, que abre a comparação direta com objetivo equilibrado, sem criar tentativa nem contabilizar resposta ou reflexão; a faixa de momentos mantém o modo de análise de quem pulou. A comparação usa o critério realmente servido, não garantia de adequação estratégica. Ver a análise antes de praticar contamina uma avaliação independente daquela decisão; os registros de prática não constituem, por si, evidência de aprendizagem. Trocar de modo reinicia a visualização, mas não apaga registros persistidos. Resultados e gates de pesquisa permanecem inalterados.

## Público e objetivo

Iniciantes e jogadores de elos mais baixos que querem compreender decisões de itemização. O sistema ensina leitura de contexto e comparação de alternativas; não mede valor pessoal, não cria classificação de habilidade alternativa e não promete subir de elo. O usuário sem partidas próprias começa com cenários didáticos sintéticos e glossário.

## Sessão de estudo

1. Abrir uma partida já encerrada ou cenário didático identificado.
2. Mostrar somente informações pré-decisão, sem resultado final, compra histórica, score ou ordem do modelo.
3. Perguntar: qual necessidade você priorizaria? Mostrar o objetivo como mini abas (Equilibrado, Sobrevivência, Dano, Utilidade) e o glossário. Escolher uma aba monta o desafio daquele objetivo; o objetivo por texto fica no assistente, depois de revelar.
4. Apresentar até quatro alternativas em ordem neutra: o melhor item para o objetivo e até três distratores coerentes (study_v2). O melhor é o item que a análise marca para o objetivo (o cartão "Para Sobrevivência"); com Equilibrado, ou sem essa marca, o 1º da análise. Exemplo real (Mordekaiser, Sobrevivência): Semblante Espiritual (melhor), Aurora e Crepúsculo e Ampulheta de Zhonya (servem menos) e Hexoplaca Experimental (boa, a mais comum). Os distratores são itens plausíveis desta decisão que também servem ao objetivo, mas com chance menor (até dois), depois o 2º da análise, para haver uma resposta boa que não é a melhor; plausíveis que não servem ao objetivo só completam. O desafio não repete a análise e não sorteia itens sem sentido. Pedir escolha e justificativa curta opcional. A justificativa só é pedida depois de escolher um item, explicando que volta no veredito para comparar com o porquê da melhor opção (autoexplicação). Incluir “não sei”, que não leva justificativa. A ordem neutra é estável por tentativa e não expõe o ranking por outro indicador.
5. Oferecer pistas em dois níveis: observar ameaças e conferir custo/atributos. Pistas se baseiam em fatos disponíveis, não revelam um vencedor. Desde 06/12/2026 elas são visuais, para não cansar com leitura:
   - ameaças: retratos, a divisão do dano mágico e físico e os traços do time inimigo, com os mesmos números que a análise usa;
   - custo/atributos: o ouro que falta e os atributos reais de cada item, em números e em português, em vez de tags cruas do catálogo.
6. Ao responder, mostrar o veredito: a nota de cada opção (Melhor, Boa, Serve menos aqui), a chance estimada nesta partida e os atributos que servem ao objetivo, quando existem. "Melhor" significa o item da análise para aquele objetivo nesta partida, não um gabarito universal; quando a resposta escolhida é mais comum que a melhor, o porquê vem dos atributos, não da chance. Depois do veredito, o desafio não repete a comparação inteira (os cartões já mostram nota, chance e atributos): "Continuar aprendendo" abre um modal com o porquê e a reflexão, e "Ver a análise completa" leva ao modo Analisar decisão, onde ficam a comparação e os compromissos. Não tratar a compra histórica nem o top-1 do modelo como gabarito universal: o veredito é relativo à análise, e o texto da comparação continua dizendo que não é gabarito. Onde houver rubrica de especialista, identificar essa origem. A melhor escolha vale +15 XP na gamificação (uma vez por decisão, e só na primeira tentativa respondida: refazer o desafio depois do veredito serve para treinar e o veredito avisa "Sem XP novo"); o XP mede prática, não habilidade.
7. Registrar reflexão: o que mudaria se a ameaça ou o orçamento fosse diferente? Começos de frase opcionais ajudam a sair do branco e a escrever algo específico (andaime que pode ser retirado depois). A reflexão fica no modal "Continue aprendendo", numa aba ao lado de "Entender a resposta". O cenário "e se o ouro fosse outro?" saiu do desafio (06/12/2026), por render pouco aprendizado e lotar a tela; ele continua no modo Analisar decisão.
8. Apresentar cenário independente do conjunto didático para tentativa sem dicas e acompanhar evolução local.

## Diário de reflexões (06/12/2026)

- Página Diário no menu (`/diario`), em três abas com endereço próprio: Entradas, Revisitar (`?aba=revisitar`) e Padrões (`?aba=padroes`).
- Uma entrada é uma tentativa respondida com algo escrito: o porquê de antes, a reflexão de depois, ou os dois. Ela mostra:
  - o retrato do momento: campeão, minuto, data, objetivo e inimigos;
  - a escolha, a nota do veredito e o melhor item, quando é outro;
  - antes e depois lado a lado;
  - os temas automáticos, tirados dos mesmos números das pistas: dano mágico ou físico, cura, tanques, muito controle, assassinos, pouco ouro (o ouro não fecha nenhuma opção) e fim de jogo (30 min ou mais).
- O texto original nunca muda. A pessoa acrescenta notas datadas (até 20 por entrada).
- Revisitas por repetição espaçada:
  - vencem 3, 10 e 30 dias depois da reflexão (ou da revisita anterior);
  - a pessoa responde "mantenho" ou "mudei de ideia", com comentário opcional;
  - cada revisita vale +5 XP.
- Padrões, contados sobre todas as respostas com nota:
  - só aparecem com 10 desafios;
  - cada grupo (tema, objetivo, campeão) precisa de 5;
  - um destaque só é citado quando o acerto do grupo se afasta 15 pontos ou mais da média, sempre com a contagem ("1 de 6, contra 50% no geral");
  - não são nota nem estimativa de habilidade.
- Busca no texto e filtros por campeão, objetivo, nota, tema e período.
- Exportar em Markdown, com os mesmos filtros e o texto do usuário escapado como citação. Para PDF, a impressão do navegador, que imprime só as entradas.
- Apagar uma entrada ou o diário inteiro, com confirmação. Somem o porquê, a reflexão e as notas; o XP já ganho fica, e a reflexão apagada não pode ser reescrita.

## Fronteira de integração

Somente Match-V5 para partidas concluídas e cenários didáticos curados. Emenda de 28/09/2026 (decisão do usuário, conceito C): League-V4 é permitido **somente em leitura e somente para a conta do próprio usuário**, para exibir o elo oficial em Minha posição; não há consulta de elo de terceiros, escada, pódio nem comparação entre jogadores, e o elo não é usado como feature de modelo nem como avaliação do aluno. Nenhum uso de Live Client Data, Spectator para estado corrente, leitura de memória, interceptação de tráfego, captura de tela da partida ativa, overlay ou automação de teclado/mouse/compras. O programa pode estar aberto enquanto alguém joga, mas não oferece acompanhamento da partida em andamento. Não há formulário de estado de uma partida ao vivo: edição de orçamento é exclusivamente cenário derivado de uma partida encerrada/didática e recebe essa identificação.

Pós-partida não autoriza apresentar conhecimento futuro como se o jogador o tivesse. Features usam corte temporal; fatos sobre adversários sem garantia de observabilidade naquele momento recebem aviso e não geram crítica ao jogador. MVP limita justificativas a composição inicial, estado próprio conhecido e informações comprovadamente acessíveis; inventário inimigo detalhado não deve virar cobrança de que o jogador soubesse algo sob névoa de guerra.

## Papel dos modelos

O ranker estima plausibilidade contextual das alternativas para comparação. O agrupamento, se validado, ajuda a estudar famílias de situações, não a classificar jogadores. O interpretador ajustado converte o objetivo declarado em enumeração; não avalia livremente a inteligência do aluno nem corrige justificativa aberta sem rubrica. Pistas e glossário são curados. Modelos não são a fonte de verdade sobre “o que você deveria ter feito”.

## Persistência e interface

learning_attempts: UUID, decision_id, objective, candidate_ids em ordem apresentada, selected_item_id nullable, skipped boolean, rationale até 1000 caracteres opcional, hint_level 0..2, revealed_at nullable, analysis_id nullable, created_at e exercise_version. Antes de reveal, API não inclui ranking/scores/compra histórica; depois inclui comparação e source dos critérios. Tentativa é local, não um perfil público. Dados de aprendizagem não alimentam treino automaticamente.

UI: modo Estudo como padrão; revisão direta pode ser revelada explicitamente, sem impedir acessibilidade ou impor resposta obrigatória. “Não sei” oferece pista ou comparação sem penalização. Glossário explica termos como composição, componente e custo restante. Relatório separa resposta inicial, pistas consultadas, comparação e reflexão.

## Avaliação pedagógica

O glossário da jornada real usa texto curado e independente da situação, disponível antes da escolha, durante o estudo e após a revelação. Abrir ou fechar o glossário não altera a tentativa, a ordem de candidatos, o nível de pistas ou a visibilidade da compra histórica. A seleção do modo de transferência sem ajuda oculta o glossário, inclusive antes de iniciar a tentativa. Essa integração é funcionalidade de apoio; testes técnicos não demonstram aprendizagem.

Além das métricas de ranking, avaliar transferência: pré-teste sem ajuda, sessão de estudo e pós-teste em casos diferentes equivalentes, com rubrica independente revisada. Medir justificativa por critérios observáveis, escolha plausível, uso de pistas e autoconfiança declarada. Amostra piloto desejada: 6–10 voluntários adultos, participação opcional e dados pseudônimos; verificar exigências da instituição antes do estudo. Não presumir aprovação institucional. Sem participantes, realizar teste de usabilidade técnico e relatar estudo de aprendizagem como pendente.

Controlar familiaridade com campeão e evitar repetir os mesmos casos. Se houver capacidade, contrabalançar versões A/B dos testes e comparar revisão direta com modo de estudo. Piloto pequeno não demonstra efeito causal nem generalização; tempo de uso e satisfação sozinhos não provam aprendizagem. Não avaliar melhora apenas pelo quanto o jogador imita o modelo.

## Políticas

O desenho prioriza ferramentas de treinamento e reflexão sobre partidas concluídas, preservando a decisão do jogador. Isso é compatível com a direção das políticas consultadas, mas não constitui aprovação formal da aplicação pela Riot. Antes de disponibilizar a jogadores, registrar o produto e revalidar caso de uso, avisos e condições de dados. Não lançar recomendações em tempo real como extensão automática.

Fontes oficiais consultadas em 14/09/2026: [documentação e política de LoL](https://developer.riotgames.com/docs/lol), [políticas gerais](https://developer.riotgames.com/policies/general).
