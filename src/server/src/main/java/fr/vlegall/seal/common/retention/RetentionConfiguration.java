package fr.vlegall.seal.common.retention;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** DATA-06 : la planification des purges ne dépend pas de celle de la limitation de débit. */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
class RetentionConfiguration {}
