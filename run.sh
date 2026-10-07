#!/bin/bash
# Router-level flags apply to every model, including cache discovered ones.
# Precedence: router CLI > [section] > ini global.
context=8192

llama-server --models-preset ~/LocalLLM/plumpen-ai/models.ini \
             --models-max 1 \
             --ctx-size $context \
             --sleep-idle-seconds 300 \
             --reasoning-budget $(($context/8)) \
             --reasoning-budget-message "Time to answer."
