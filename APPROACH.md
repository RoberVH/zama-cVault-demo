# Approach and reflection

## Product and documentation feedback

I first learned about homomorphic encryption more than a year ago. I thought it had the potential to change a great deal, but I also believed it would take much longer to become practical. When I came across Zama through a job posting, I was genuinely impressed by the advances in performance and functionality.

As a former sales engineer who moved into blockchain development, I was attracted by the potential of this technology to bring more privacy, trust, and fairness to society. Although I was initially impressed by zero-knowledge proofs, I find the possibility of performing computations directly on encrypted data particularly exciting. I believe [fully homomorphic encryption (FHE)] opens the door to a new generation of applications where privacy can be an integral part of their functionality.

I started with the basic examples and soon found myself immersed in the documentation and related technical material. I did not encounter any specific errors in the documentation that prevented me from implementing the quickstart. I spent more time than originally anticipated investigating the underlying architecture and the DeFi-related aspects of several standards, as well as tracing on-chain operations.

While this extended the time required to complete the exercise beyond my original deadline, it gave me a deeper understanding of the technology and allowed me to approach the demonstration from both a product integration and a technical pre-sales perspective.

The most time-consuming part was reading and analyzing transaction receipts and explorer logs, tracing contract interactions, and reviewing the associated interfaces and implementations.

One improvement I would suggest is a versioned, end-to-end technical example that complements the quickstart by explaining what happens behind the scenes at each stage, both on-chain and within Zama's underlying infrastructure. It could include:

- Contract interactions and relevant events.
- The creation and transformation of encrypted handles.
- Access control permissions and their purpose.
- The role of the off-chain infrastructure in FHE operations and decryption.
- The operation of the Key Management System (KMS).

Finally, the roughly hourly batch processing interval on Sepolia made debugging and validating the complete application flow more time-consuming.

## AI assistance

I used Codex in VS Code to develop and refine the application. I also used Claude, Gemini, Meta AI, ChatGPT, DeepSeek, Qwen Studio, Copilot, and Grok chatbots to research and organize [information from the SDK documentation]. Using different tools allowed me to [organize information more quickly by topic across different chatbots and have access to a larger pool of AI tokens].

Besides OpenAI's Codex, Claude, Meta AI, and Gemini were the most helpful tools.

I noticed that some AI-generated responses contradicted earlier answers. When I pointed out these inconsistencies, the chatbots corrected their responses.

My development environment was Linux Mint 22.3 Zena.

This exercise has been a pleasure, and I can't wait to continue deepening my knowledge of the protocol.